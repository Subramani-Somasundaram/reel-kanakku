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

  // Amounts of 1,000 or more show whole units ("₹64,661"); smaller amounts keep
  // paise only when they have any ("₹279.20", "₹150"). Grouping follows the
  // currency's locale, so INR uses Indian lakh grouping.
  const formatCurrency = useCallback(
    (amount) => {
      const n = Number(amount) || 0;
      const isWhole = Math.abs(n) >= 1000 || Number.isInteger(n);
      return `${currency?.symbol}${n.toLocaleString(currency?.locale || 'en-IN', {
        minimumFractionDigits: isWhole ? 0 : 2,
        maximumFractionDigits: isWhole ? 0 : 2,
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
