/**
 * Organ pages used to carry their own back arrow, which always went to
 * Overview whatever the member had come from. The member shell's header now
 * shows Back, the parent and the page name on every second-level screen, so
 * this renders nothing. It stays as a named slot so the organ pages do not
 * need to change when the header does.
 */
export function OrganPageBackButton() {
  return null;
}
