// Rebrand prose when it is shown. Preserve existing URLs, email addresses,
// identifiers and the original text stored in the database.
export const brandCopy = text => typeof text === "string"
  ? text.replace(/https?:\/\/[^\s<>"']+|[\w.+-]+@[\w.-]+|(?<![\w@./-])gigaly(?![\w@/-]|\.[\w])/gi,
      match => match.toLowerCase() === "gigaly" ? "GIGASUB" : match)
  : text;
