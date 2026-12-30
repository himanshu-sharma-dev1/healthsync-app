"""Clinic vocabulary for search only. Never rewrite a source or signed text."""
import re

# Administrative concepts need context: 'late' alone can mean overdue.
GROUPS = {
    'reschedule': r'reschedul\w*|mov(?:e|ed|ing) (?:the |my )?(?:visit|appointment)|chang\w* (?:of |my |the )?(?:appointment|visit) (?:date|day|time)',
    'receipt': r'receipts?|proof of payment|payment confirmation',
    'interpreter': r'interpreters?|translation (?:help|support|services?)|language (?:help|support|assistance)',
    'telehealth': r'tele(?:health|medicine|consultation)|video (?:call|visit|appointment|consultation)|(?:virtual|remote|online) (?:visit|consultation|appointment)',
    'insurance': r'insurance|coverage (?:documents|details|paperwork)|health cover',
    'evening': r'evening|after work|late (?:slot|appointment)|after hours',
    'partial_pickup': r'(?:partial|incomplete) (?:collection|pickup)',
    'journal': r'journal|diary|logbook',
    'commute': r'commut\w*|(?:to|from) (?:the )?(?:office|workplace|work)',
}
PATTERNS = [(name, re.compile(r'\b(?:' + pattern + r')\b', re.IGNORECASE)) for name, pattern in GROUPS.items()]


def concepts(text):
    return {name for name, pattern in PATTERNS if pattern.search(text)}
