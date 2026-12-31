import {
  createContext,
  ReactNode, RefObject,
  useContext
} from 'react';
import { BottomSheetModal } from '@gorhom/bottom-sheet';

interface BottomSheetContextType {
  errorView: RefObject<BottomSheetModal<{ message: string }> | null>;
  logView: RefObject<BottomSheetModal | null>;
  loginView: RefObject<BottomSheetModal | null>;
}

const PayBottomSheetContext = createContext<BottomSheetContextType | undefined>(undefined);

interface LogProviderProps extends BottomSheetContextType {
  children: ReactNode;
}

export const PayBottomSheetProvider: React.FC<LogProviderProps> = ({ children, logView, loginView, errorView }) => {
  return <PayBottomSheetContext.Provider value={{ loginView, logView, errorView }}>{children}</PayBottomSheetContext.Provider>;
};

export const usePayBottomSheet = (): BottomSheetContextType => {
  const context = useContext(PayBottomSheetContext);
  if (!context) {
    throw new Error('useLogs must be used within a LogProvider');
  }
  return context;
};