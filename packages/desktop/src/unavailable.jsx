// These view types are unreachable from the read-only scenes. Keep native
// display clients and the PDF worker out of the public browser bundle.
export default function Unavailable() {
  return null;
}
export { Unavailable as VncDesktopPage };
