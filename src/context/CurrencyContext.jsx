import React, { createContext, useContext, useState, useCallback } from 'react';

export const CURRENCIES = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', locale: 'en-IN' },
  { code: 'USD', symbol: '$', name: 'US Dollar', locale: 'en-US' },
  { code: 'EUR', symbol: '€', name: 'Euro', locale: 'de-DE' },
  { code: 'GBP', symbol: '£', name: 'British Pound', locale: 'en-GB' },
];

const CurrencyContext = createContext(null);

export const CurrencyProvider = ({ children }) => {
  const [currencyCode, setCurrencyCode] = useState(() => {
    return localStorage.getItem('preferredCurrency') || 'INR';
  });

  const currency = CURRENCIES?.find((c) => c?.code === currencyCode) || CURRENCIES?.[0];

  // Always show exact paise ("₹64,661.10") with the currency's locale grouping,
  // so per-movie figures add up exactly to the yearly and all-time totals.
  const formatCurrency = useCallback(
    (amount) => {
      const n = Number(amount) || 0;
      return `${currency?.symbol}${n.toLocaleString(currency?.locale || 'en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    },
    [currency]
  );

  const formatCurrencyShort = useCallback(
    (amount) => {
      const n = Number(amount) || 0;
      return `${currency?.symbol}${Math.round(n).toLocaleString(currency?.locale || 'en-IN')}`;
    },
    [currency]
  );

  const changeCurrency = useCallback((code) => {
    localStorage.setItem('preferredCurrency', code);
    setCurrencyCode(code);
  }, []);

  return (
    <CurrencyContext.Provider value={{ currency, currencyCode, formatCurrency, formatCurrencyShort, changeCurrency, CURRENCIES }}>
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error('useCurrency must be used within CurrencyProvider');
  return ctx;
};

export default CurrencyContext;
