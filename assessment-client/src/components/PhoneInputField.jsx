import { useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { COUNTRY_CODES } from '../constants/countryCodes';

const PhoneInputField = ({
  countryCode = '+91',
  phoneNumber = '',
  onCountryCodeChange,
  onPhoneNumberChange,
  label = 'Phone Number',
  required = true,
  placeholder,
  error = null,
  disabled = false,
}) => {
  const [focused, setFocused] = useState(false);

  const selectedCountry =
    COUNTRY_CODES.find((c) => c.code === countryCode) || COUNTRY_CODES[0];
  const digits = String(phoneNumber || '').replace(/\D/g, '');
  const maxLen = selectedCountry?.maxDigits || 15;
  const minLen = selectedCountry?.minDigits || 7;
  const isComplete =
    digits.length >= minLen &&
    digits.length <= maxLen &&
    (!selectedCountry?.pattern || selectedCountry.pattern.test(digits));

  const handleDigitsChange = (e) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, maxLen);
    onPhoneNumberChange?.(raw);
  };

  return (
    <div>
      {label && (
        <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
          {label} {required && '*'}
        </label>
      )}
      <div
        className={`flex items-stretch rounded-lg border transition bg-white overflow-hidden ${
          error
            ? 'border-red-500 ring-1 ring-red-500/20'
            : focused
            ? 'border-blue-500 ring-1 ring-blue-500/20'
            : 'border-slate-300'
        } ${disabled ? 'opacity-65 bg-slate-100 cursor-not-allowed' : ''}`}
      >
        <select
          value={countryCode}
          disabled={disabled}
          onChange={(e) => onCountryCodeChange?.(e.target.value)}
          aria-label={`${label} country code`}
          className="bg-slate-50 border-r border-slate-200 px-2 py-2.5 text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer shrink-0 max-w-[115px]"
        >
          {COUNTRY_CODES.map((c) => (
            <option key={`${c.code}-${c.country}`} value={c.code}>
              {c.flag} {c.code}
            </option>
          ))}
        </select>

        <input
          type="tel"
          inputMode="numeric"
          value={digits}
          disabled={disabled}
          onChange={handleDigitsChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder || selectedCountry?.placeholder || 'Enter phone number'}
          maxLength={maxLen}
          className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />

        {digits.length > 0 && (
          <div className="flex items-center pr-2.5 shrink-0 text-[10px] font-semibold">
            {isComplete ? (
              <span className="inline-flex items-center gap-1 text-emerald-600">
                <CheckCircle2 size={13} />
                {digits.length}/{maxLen}
              </span>
            ) : (
              <span className="text-slate-400">
                {digits.length}/{maxLen}
              </span>
            )}
          </div>
        )}
      </div>

      {error && (
        <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1">
          <AlertCircle size={12} className="shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
};

export default PhoneInputField;
