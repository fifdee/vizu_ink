// Shim to force usage of the global 'ort' object loaded via CDN
// This prevents multiple instances of onnxruntime-web from being loaded
// and causing "cannot register backend" errors.

const ort = window.ort;

if (!ort) {
    console.error('ONNX Runtime Web not found on window.ort. Make sure the CDN script is loaded.');
}

export const {
    env,
    InferenceSession,
    Tensor,
    OnnxValue,
    Map,
    Backend
} = ort || {};

export default ort;
