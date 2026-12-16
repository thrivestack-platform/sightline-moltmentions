// Addresses that come from the API (cited pages, audited pages, source links) end up in links.
// Only web addresses are allowed: a javascript: or data: address would run when clicked.
export const safeHttpUrl = (value) => (typeof value === "string" && /^https?:\/\//i.test(value) ? value : null);
