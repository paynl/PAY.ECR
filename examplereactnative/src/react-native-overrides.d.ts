// react-native no longer ships typings for deep imports into `Libraries/*`
// (the `exports` map sets `types: null` for that path), so any deep import of
// its Flow-era modules resolves as untyped. Declare the ones this app uses.
declare module 'react-native/Libraries/vendor/emitter/EventEmitter';

// Codegen specs import `EventEmitter` from this path (see the 0.88 native module
// docs). At runtime the module is empty — `EventEmitter<T>` is purely a type.
// Use the generated definition, which is the one codegen is checked against.
declare module 'react-native/Libraries/Types/CodegenTypes' {
  export type { EventEmitter } from 'react-native/types_generated/Libraries/Types/CodegenTypes';
}
