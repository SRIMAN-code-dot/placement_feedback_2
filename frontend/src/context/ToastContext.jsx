import { createContext, useCallback, useContext, useState } from 'react';

const ToastContext = createContext({ toast: () => {} });

let nextId = 1;

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const toast = useCallback((message, type = 'ok') => {
    const id = nextId++;
    setItems((prev) => [...prev, { id, message, type }]);
    const ttl = type === 'err' ? 5200 : 3200;
    setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, ttl);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast ${item.type}`} role="status">
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
