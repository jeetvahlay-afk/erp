export const COUNTRY_CODES = [
  { code: '+91', country: 'India', flag: '🇮🇳', minDigits: 10, maxDigits: 10, pattern: /^[6-9]\d{9}$/, placeholder: 'Enter phone number' },
  { code: '+1', country: 'United States / Canada', flag: '🇺🇸', minDigits: 10, maxDigits: 10, pattern: /^[2-9]\d{9}$/, placeholder: 'Enter phone number' },
  { code: '+44', country: 'United Kingdom', flag: '🇬🇧', minDigits: 10, maxDigits: 11, pattern: /^\d{10,11}$/, placeholder: 'Enter phone number' },
  { code: '+971', country: 'UAE', flag: '🇦🇪', minDigits: 9, maxDigits: 9, pattern: /^5\d{8}$/, placeholder: 'Enter phone number' },
  { code: '+61', country: 'Australia', flag: '🇦🇺', minDigits: 9, maxDigits: 9, pattern: /^4\d{8}$/, placeholder: 'Enter phone number' },
  { code: '+65', country: 'Singapore', flag: '🇸🇬', minDigits: 8, maxDigits: 8, pattern: /^[89]\d{7}$/, placeholder: 'Enter phone number' },
  { code: '+966', country: 'Saudi Arabia', flag: '🇸🇦', minDigits: 9, maxDigits: 9, pattern: /^5\d{8}$/, placeholder: 'Enter phone number' },
  { code: '+974', country: 'Qatar', flag: '🇶🇦', minDigits: 8, maxDigits: 8, pattern: /^[3567]\d{7}$/, placeholder: 'Enter phone number' },
  { code: '+965', country: 'Kuwait', flag: '🇰🇼', minDigits: 8, maxDigits: 8, pattern: /^[569]\d{7}$/, placeholder: 'Enter phone number' },
  { code: '+968', country: 'Oman', flag: '🇴🇲', minDigits: 8, maxDigits: 8, pattern: /^[79]\d{7}$/, placeholder: 'Enter phone number' },
  { code: '+973', country: 'Bahrain', flag: '🇧🇭', minDigits: 8, maxDigits: 8, pattern: /^[36]\d{7}$/, placeholder: 'Enter phone number' },
  { code: '+49', country: 'Germany', flag: '🇩🇪', minDigits: 10, maxDigits: 11, pattern: /^1[5-7]\d{8,9}$/, placeholder: 'Enter phone number' },
  { code: '+33', country: 'France', flag: '🇫🇷', minDigits: 9, maxDigits: 9, pattern: /^[67]\d{8}$/, placeholder: 'Enter phone number' },
  { code: '+81', country: 'Japan', flag: '🇯🇵', minDigits: 10, maxDigits: 10, pattern: /^[789]0\d{8}$/, placeholder: 'Enter phone number' },
  { code: '+86', country: 'China', flag: '🇨🇳', minDigits: 11, maxDigits: 11, pattern: /^1[3-9]\d{9}$/, placeholder: 'Enter phone number' },
  { code: '+977', country: 'Nepal', flag: '🇳🇵', minDigits: 10, maxDigits: 10, pattern: /^9[78]\d{8}$/, placeholder: 'Enter phone number' },
  { code: '+880', country: 'Bangladesh', flag: '🇧🇩', minDigits: 10, maxDigits: 10, pattern: /^1[3-9]\d{8}$/, placeholder: 'Enter phone number' },
  { code: '+94', country: 'Sri Lanka', flag: '🇱🇰', minDigits: 9, maxDigits: 9, pattern: /^7\d{8}$/, placeholder: 'Enter phone number' },
  { code: '+92', country: 'Pakistan', flag: '🇵🇰', minDigits: 10, maxDigits: 10, pattern: /^3\d{9}$/, placeholder: 'Enter phone number' },
  { code: '+60', country: 'Malaysia', flag: '🇲🇾', minDigits: 9, maxDigits: 10, pattern: /^1\d{8,9}$/, placeholder: 'Enter phone number' },
  { code: '+63', country: 'Philippines', flag: '🇵🇭', minDigits: 10, maxDigits: 10, pattern: /^9\d{9}$/, placeholder: 'Enter phone number' },
  { code: '+64', country: 'New Zealand', flag: '🇳🇿', minDigits: 9, maxDigits: 10, pattern: /^2\d{7,8}$/, placeholder: 'Enter phone number' },
  { code: '+27', country: 'South Africa', flag: '🇿🇦', minDigits: 9, maxDigits: 9, pattern: /^[6-8]\d{8}$/, placeholder: 'Enter phone number' },
  { code: '+7', country: 'Russia / KZ', flag: '🇷🇺', minDigits: 10, maxDigits: 10, pattern: /^9\d{9}$/, placeholder: 'Enter phone number' },
];

export const parsePhoneNumber = (rawPhone) => {
  if (!rawPhone) return { countryCode: '+91', phoneNumber: '' };

  const trimmed = String(rawPhone).trim();
  if (trimmed.startsWith('+')) {
    const sorted = [...COUNTRY_CODES].sort((a, b) => b.code.length - a.code.length);
    for (const c of sorted) {
      if (trimmed.startsWith(c.code)) {
        const remainingDigits = trimmed.slice(c.code.length).replace(/\D/g, '');
        return { countryCode: c.code, phoneNumber: remainingDigits };
      }
    }
  }

  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
    return { countryCode: '+91', phoneNumber: digitsOnly.slice(2) };
  }
  if (digitsOnly.length === 11 && digitsOnly.startsWith('0')) {
    return { countryCode: '+91', phoneNumber: digitsOnly.slice(1) };
  }

  return { countryCode: '+91', phoneNumber: digitsOnly };
};

export const validatePhoneNumber = (countryCode, phoneNumber) => {
  const code = countryCode || '+91';
  const digits = String(phoneNumber || '').replace(/\D/g, '');

  if (!digits) {
    return 'Phone Number is required.';
  }

  const country = COUNTRY_CODES.find((c) => c.code === code);

  if (code === '+91') {
    if (!/^[6-9]/.test(digits)) {
      return 'Indian mobile numbers must start with 6, 7, 8, or 9.';
    }
    if (digits.length !== 10) {
      return `Indian mobile number must be exactly 10 digits (${digits.length}/10 entered).`;
    }
    return null;
  }

  if (country) {
    if (digits.length < country.minDigits || digits.length > country.maxDigits) {
      const lenStr =
        country.minDigits === country.maxDigits
          ? `${country.minDigits}`
          : `${country.minDigits}-${country.maxDigits}`;
      return `${country.country} phone number must be ${lenStr} digits.`;
    }
    if (country.pattern && !country.pattern.test(digits)) {
      return `Invalid ${country.country} phone number format.`;
    }
    return null;
  }

  if (digits.length < 7 || digits.length > 15) {
    return 'Phone number must be between 7 and 15 digits.';
  }

  return null;
};
