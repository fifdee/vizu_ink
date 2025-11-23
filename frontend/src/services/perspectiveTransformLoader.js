// Wrapper to properly load perspective-transform library in ES module context
export async function loadPerspectiveTransform() {
  // Store the current global context
  const originalThis = this

  // Ensure 'this' is bound to global object for the library's IIFE
  // The library expects to run with 'this' === window/global
  const global = typeof globalThis !== 'undefined' ? globalThis : this

  // Patch the context to prevent errors
  if (!global.numeric) {
    global.numeric = {}
  }

  // Import the library
  const module = await import('perspective-transform')

  // Return the constructor function
  return module.default || module.PerspT || module.PerspectiveTransform
}
