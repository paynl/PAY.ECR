<img src="https://www.pay.nl/uploads/1/brands/main_logo.png" width="100px" />

# PAY.POS Local ECR - Message protocol (TCP)

### Important data:
- The message protocol uses TCP (unlike the discovery protocol) on port 8888 - This ensures the packets are received correctly
- The message protocol uses JSON objects with UTF-8 encoding

### Authentication

Authentication is **mandatory** for all messages, including `PING`: every message must contain a valid `hash`. The examples in this document leave it out for readability.

Before you connect an ECR, add an activation code on the terminal: open the settings, go to **Connect** and choose **Add activation code** under **Terminal security**.
The terminal then shows a 12-digit code (`1234-5678-9012`), also as QR code and barcode. Enter it once in the ECR and store it securely. Never log it.

If the terminal has several activation codes, each of them is accepted. Use one per ECR.

#### Calculating the hash

1. Create the message as compact JSON, without `hash` and without `null` values.
2. In that JSON, replace `<`, `>`, `&`, `=` and `'` with `\u003c`, `\u003e`, `\u0026`, `\u003d` and `\u0027`. Also write the line separators U+2028 and U+2029 as `\u2028` and `\u2029`. Do not escape `/`.
3. Calculate the HMAC-SHA256 of the result (UTF-8), with the 12 digits of the activation code (without dashes) as key.
4. Add the outcome to the message as a hexadecimal string in `hash`. Keep the other properties in the same order.

The replacements in step 2 are only needed for the calculation, the message itself may contain the normal characters.

Example with activation code `1234-5678-9012`:
```json
{"type":"PING","hash":"4c7ee6c108491b9c7efaecca90f21a07f068d13f63a5e7696049dd604649d481"}
```

#### Unauthorized

If the hash is missing or incorrect, the message is not executed and you receive an [`ERROR`](#error-message) with one of these reasons:

| **Reason**                               | **Meaning**                                                             |
|------------------------------------------|-------------------------------------------------------------------------|
| `Unauthorized - no hash received`        | The message has no `hash`, ask the user for the activation code         |
| `Unauthorized - incorrect hash received` | The code is wrong or removed from the terminal, or the hash is incorrect |

### Messages

#### PING message
To ensure you are able to connect to the terminal you can always send a PING message.

##### Request
| **Property** | **Type/value**  | **Description**                                                 |
|--------------|-----------------|-----------------------------------------------------------------|
| `type`       | `PING` (String) |                                                                 |

##### Response
| **Property** | **Type/value**  | **Description**                                                                                                 |
|--------------|-----------------|-----------------------------------------------------------------------------------------------------------------|
| `type`       | `PONG` (String) |                                                                                                                 |
| `status`     | String          | Represents the current state of the terminal. Possible values: `IDLE`, `BOOTING`, `ORDER_PRESENTING`, or `BUSY` |

#### ERROR message
Every message can respond with an error message.
Be prepared for this.

##### Response
| **Property** | **Type/value**   | **Description**                                     |
|--------------|------------------|-----------------------------------------------------|
| `type`       | `ERROR` (String) |                                                     |
| `reason`     | String           | The reason of the error. Might contain an exception. Starts with `Unauthorized -` if [authentication](#authentication) fails |

#### TRANSACTION_START
If you want to start a transaction, use this message. NOTE: you will receive [`TRANSACTION_EVENT`](#transaction_event) during the transaction

##### Request
| **Property**        | **Type/value**               | **Description**                                                                                                            |
|---------------------|------------------------------|----------------------------------------------------------------------------------------------------------------------------|
| `type`              | `TRANSACTION_START` (String) |                                                                                                                            |
| `transaction`       | Object                       | The transaction object (see [Order:Create](https://developer.pay.nl/reference/api_create_order-1) for the possible values) |
| `transaction.type`  | String                       | The type of transaction you want to do, possible options: `PAYMENT`, `REFUND` or `AUTH`                                    |
| `service`           | Object                       | If you want to use service injection, make sure these values are provided                                                  |
| `service.serviceId` | String                       |                                                                                                                            |
| `service.secret`    | String                       |                                                                                                                            |

#### TRANSACTION_STOP
If you want to cancel a running transaction, use this

##### Request
| **Property**        | **Type/value**              | **Description**  |
|---------------------|-----------------------------|------------------|
| `type`              | `TRANSACTION_STOP` (String) |                  |

#### TRANSACTION_EVENT
During a transaction, you will receive these events

##### Response
| **Property** | **Type/value**                                                                                                | **Description**                                                                                                                                                                                           |
|--------------|---------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `type`       | `TRANSACTION_EVENT` (String)                                                                                  |                                                                                                                                                                                                           |
| `event`      | `STARTED`, `PROCESSING`, `CANCELLED`, `COMPLETED`, `FAILED`, `QUEUED`, `PIN_INPUT_PENDING`, `PIN_INPUT_ERROR` | The different events during the transaction. NOTE: the transaction is only in a 'finished' state when the following events have been sent: `CANCELLED`, `COMPLETED`, `FAILED`, `QUEUED`,`PIN_INPUT_ERROR` |
| `approved`   | Boolean                                                                                                       | When in `COMPLETED` the transaction can be approved or declined                                                                                                                                           |
| `message`    | String                                                                                                        | Some extra information regarding                                                                                                                                                                          |
| `orderId`    | String                                                                                                        | When transaction is approved, you will receive the orderId to [confirm the order](#confirming-the-order)                                                                                                       |
| `ticket`     | Base64-UTF8 String                                                                                            | When transaction is approved, you will receive the ticket of the transaction. You must make it possible to share this ticket via email or print                                                           |

#### Confirming the order

After `COMPLETED` with `approved: true`, the ECR **must** confirm the order with PAY. before releasing goods. The local message alone is not proof of payment. Use either of these options, both are fine:

**Option 1: request the status from the GMS API.**

```
GET https://rest.pay.nl/v2/transactions/<orderId>/status
Authorization: Basic base64(<AT-code>:<API token>)
```

The transaction is not available immediately: PAY. needs a moment to sync the data. Wait a few seconds after `COMPLETED` before the first request, and retry a few times if the transaction is not found or not final yet. See [Transaction:Status](https://developer.pay.nl/reference/get_transactions-transactionid-status) for the full response.

Do not use the Order API (`connect.pay.nl`), it does not contain ECR payments.

**Option 2: wait for the exchange.** PAY. calls the exchange URL of your sales location when the status changes. For PAY.POS payments the `action` is `new_ppt`. Match it on `orderId`, and [verify the signature](https://developer.pay.nl/docs/signing-2) before you trust the content. See [Pay.POS exchange](https://developer.pay.nl/docs/exchange-paypos) for the payload. If you still receive the legacy payload, which has no status, use option 1 to get the status.

In both cases, only release the goods if `status.code` is `100` (paid), or `95` (authorised) for an `AUTH` transaction, and `amount.value` (in cents) is at least the amount you requested. If you cannot confirm the order, do not release the goods.
Do this from your backend, so the API token is not stored in the ECR.

#### HISTORY_LIST

If you wish to get the transaction history of the terminal, use this.
NOTE: The terminal only stores the last 20 transactions and will return a summarised version.
To get the full transaction use [HISTORY_GET](#history_get)

##### Request
| **Property** | **Type/value**          | **Description** |
|--------------|-------------------------|-----------------|
| `type`       | `HISTORY_LIST` (String) |                 |

##### Response
| **Property**        | **Type/value**                    | **Description**                                                                           |
|---------------------|-----------------------------------|-------------------------------------------------------------------------------------------|
| `type`              | `HISTORY_LIST_RESPONSE` (String)  |                                                                                           |
| `items`             | Array                             |                                                                                           |
| `items[].id `       | String or null                    | The MV-code of the transaction (might be null if transaction has not reached `COMPLETED`) |
| `items[].orderId`   | String or null                    | The orderId of the transaction (might be null if transaction has not reached `COMPLETED`) | 
| `items[].reference` | String or null                    |                                                                                           |
| `items[].status`    | String                            | `CANCEL`, `FAILED`, `SUCCESS`, `EXPIRED`, `QUEUED`                                        |
| `items[].createdAt` | ISO8601 (String)                  | The datetime of when transaction was "finished"                                           |

#### HISTORY_GET

This will return the complete transaction or an ERROR message if not found

##### Request
| **Property** | **Type/value**         | **Description**                                          |
|--------------|------------------------|----------------------------------------------------------|
| `type`       | `HISTORY_GET` (String) |                                                          |
| `needle`     | String                 | The needle can be either: MV-code, OrderId, or reference |

##### Response
| **Property**  | **Type/value**                  | **Description**                                                                           |
|---------------|---------------------------------|-------------------------------------------------------------------------------------------|
| `type`        | `HISTORY_GET_RESPONSE` (String) |                                                                                           |
| `id `         | String or null                  | The MV-code of the transaction (might be null if transaction has not reached `COMPLETED`) |
| `orderId`     | String or null                  | The orderId of the transaction (might be null if transaction has not reached `COMPLETED`) | 
| `reference`   | String or null                  |                                                                                           |
| `status`      | String                          | `CANCEL`, `FAILED`, `SUCCESS`, `EXPIRED`, `QUEUED`                                        |
| `description` | String or null                  |                                                                                           |
| `createdAt`   | ISO8601 (String)                | The datetime of when transaction was "finished"                                           |
| `ticket`      | Base64 String or null           |                                                                                           |
| `amount`      | long                            |                                                                                           |
| `currency`    | String                          |                                                                                           |
| `cardNumber`  | String or null                  | A masked version of the card number                                                       |

#### ORDER_CREATE / ORDER_UPDATE

This is a special mode in the PAY.POS app, which allows you to use the terminal to show the products to the customer.
You can create an order once, update it infinite times, start it once, and needs to be cancelled via [ORDER_STOP](#order_stop), before you can create a new one.

##### Request
| **Property**        | **Type/value**                           | **Description**                                                                                                                          |
|---------------------|------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------|
| `type`              | `ORDER_CREATE` / `ORDER_UPDATE` (String) | Use `ORDER_CREATE` once and use `ORDER_UPDATE` to add or delete new items. ORDER_UPDATE will overwrite the current order in the terminal |
| `transaction`       | Object                                   | The transaction object (see [Order:Create](https://developer.pay.nl/reference/api_create_order-1) for the possible values)               |
| `service`           | Object                                   | If you want to use service injection, make sure these values are provided                                                                |
| `service.serviceId` | String                                   |                                                                                                                                          |
| `service.secret`    | String                                   |                                                                                                                                          |

#### ORDER_STOP

##### Request
| **Property**     | **Type/value**        | **Description** |
|------------------|-----------------------|-----------------|
| `type`           | `ORDER_STOP` (String) |                 |

#### ORDER_START

In order to transform the order into a transaction and start card scan, send the `ORDER_START` message to the terminal

##### Request
| **Property**   | **Type/value**           | **Description**                                                                                                                                         |
|----------------|--------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------|
| `type`         | `ORDER_START` (String)   |                                                                                                                                                         |
| `syncProducts` | boolean (default: false) | Let's PAY.POS know whether the products from this order should be synced to PayNL. By default PAY.POS will remove the products before sending it to PAY |
