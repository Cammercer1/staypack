// Session storage is per tab. Keep public viewer sessions and unrelated settings intact.
const privatePrefixes = [
  "staypack:proposal-publication:",
  "property-import:",
  "staypacks:new-listing:",
  "social:last:",
];

export function clearWorkspaceStorage() {
  try {
    const store = window.sessionStorage;
    for (let index = store.length - 1; index >= 0; index--) {
      const key = store.key(index);
      if (
        key &&
        (key === "staypack:rental-confirmation" ||
          privatePrefixes.some((prefix) => key.startsWith(prefix)))
      ) {
        store.removeItem(key);
      }
    }
  } catch {
    // Navigation must still work when the browser blocks storage.
  }
}
