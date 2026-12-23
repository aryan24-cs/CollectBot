# UI and accessibility

Use the supplied CollectBot artwork, white cards on #F8F5F2 or #F4F0EB surfaces, #111111 primary text and #666666 secondary text. Brand pink #EC1E63 and violet #8B3DFF form the 135-degree accent gradient. Keep financial status visible in text. Check small text against the actual background and avoid relying on hue for success, errors or permissions.

The shared CSS updates palette, focus treatment, reduced motion and small-screen input behavior. Auth now includes recovery and reset. The overview has a retry path, accessible labels and fewer unsupported claims. The dashboard shell adds a keyboard-accessible mobile drawer and workspace notification list. Marketing uses stored data and identifies unsent drafts. Settings identifies unavailable WhatsApp delivery. Invoice editing distinguishes saving from email acceptance. Existing pages with local colors, dense tables, independent dialog patterns or client-only loading remain partially migrated.

## Browser evidence

Local Chrome ran at height 820 and widths 360, 390, 768, 1024, 1280, 1366, 1440 and 1920. The public home, login, signup, join and forgot-password pages loaded and had no document-level horizontal overflow. The login to recovery round trip worked. The before captures are from the pre-redesign pass after early dependency/backend work. No customer records were used.

| Screen | Before | After |
|---|---|---|
| Sign in, 360 | [Before](qa/beforelogin360.png) | [After](qa/afterlogin360.png) |
| Sign in, 1366 | [Before](qa/beforelogin1366.png) | [After](qa/afterlogin1366.png) |
| Signup, 360 | [Before](qa/beforesignup360.png) | [After](qa/aftersignup360.png) |
| Signup, 1366 | [Before](qa/beforesignup1366.png) | [After](qa/aftersignup1366.png) |

Acceptance still needs keyboard traversal, screen reader and contrast checks, focus restoration after dialogs, 200% zoom, authenticated tables at every width, filters, pagination, failed and empty requests, role navigation and different currency/locale data. Overflow assertions alone cannot establish accessibility or visual consistency.
