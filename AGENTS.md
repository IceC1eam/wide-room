# Project instructions

- This is a local-first, pure frontend photo editor. All photo decoding, editing, and export must stay inside the browser.
- The local Node.js server only serves static files and binds to loopback. Do not add photo upload endpoints, tracking, or remote conversion services.
- A request to publish source on GitHub does not authorize deployment of a website. Do not publish to Sites, GitHub Pages, or another host without an explicit request to deploy the application.
- Preserve the fixed WIDE image-area ratio of 99:62 (or 62:99 in portrait). Preview-only film borders must not appear in the default print export.
- Keep HEIC assets local and retain upstream license notices. Preserve original Blobs, use preview-only thumbnails, and decode original pixels again for export without JPEG intermediates. Share geometry and watermark layout between preview and export; use the fixed worker resampler for final photo pixels.
- Paper styles only affect the preview. Keep creative rainbow clearly distinct from official WIDE film designs; do not bake preview borders into print exports.
- Run `npm run check` after JavaScript changes. Verify relevant editing and export behavior in a browser when changing those paths.
- Before deleting existing files, directories, Git refs, remote resources, or clearing existing data, show the exact targets and scope and obtain explicit user approval. General task authorization and cleanup convenience do not count as deletion approval. Do not work around this requirement through another tool or interpreter.
