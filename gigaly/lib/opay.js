export function opayAccount() {
  const name = process.env.OPAY_ACCOUNT_NAME?.trim();
  const number = process.env.OPAY_ACCOUNT_NUMBER?.trim();
  return name && /^\d{10}$/.test(number || "") ? { name, number } : null;
}
export function transferReference(value) {
  const ref = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^[A-Z0-9-]{6,100}$/.test(ref) && /[A-Z0-9]/.test(ref) ? ref : null;
}
