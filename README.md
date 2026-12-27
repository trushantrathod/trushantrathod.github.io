# Trushant Rathod · Space portfolio

## Open locally

Extract the entire archive and open `index.html` in a modern browser. Keep the HTML, CSS, JavaScript and `assets` folder together. There are no dependencies to install. Fonts, icon files, character animations, project demonstrations and illustrations work offline. External pages need internet access. Email links open the visitor's configured mail app.

## Design and controls

- The first visit follows the system color preference. Select the sun beside Contact for light mode or the moon for dark mode. The pixel cubes spread from the button and reveal the new palette in under a second. The browser remembers this choice when storage is available. A change in the system theme restores automatic selection.
- The runner picks up four coins and celebrates at the flag before the loop restarts. The site uses your device’s reduced motion preference, hides the pointer effect on touch devices and pauses demos outside the viewport.
- The navbar slides away on downward scroll and returns on upward scroll or keyboard focus. Its links are Home, About, Projects, Journey, Research and Contact. On phones the logo takes you home. Get in touch scrolls to Contact. On small phones View resume is in the hero. Use the individual Profile links to open coding profiles.
- About includes the tech stack. Journey brings the internship, degree and competitive profiles together. The original links to `#stack` and `#coding` still work.
- Only the two navbar runners and the three project characters display “Shoot me!” every three seconds. Click, tap or press Enter or Space to make them tumble, scatter and reappear. Tap a floating astronaut or a passing rocket to trigger a short particle burst. The travelers come back automatically. They are also reachable with Tab and Enter or Space.
- With reduced motion enabled, the theme changes immediately and characters briefly disappear without animated effects.
- Hover over your photo for a 3D tilt. Tap, click or focus the portrait and press Enter or Space to take away one heart. The first hit prompts return fire with a brief red glow and screen shake. The third hit makes the photo fall and dissolve into sand. Once it disappears, the countdown lasts three seconds before all three hearts return. Reduced motion skips the projectiles, flashes and shaking. See `setupHearts` to change the timing. Hover over a technology or tap its logo to open a short note. Keyboard users can Tab into a group, move with the arrow keys and dismiss notes with Escape.
- In About, the two friends greet each other, plant a seed, water it and celebrate the flower. The competitive profiles have short words of encouragement. In Contact, the tabby explores the desk while the computer plays two tiny arcade games in daylight. At night, the cat climbs onto the blanket and both the cat and monitor fall asleep. With reduced motion, both scenes use still poses.
- The sky spans the page. It dims under the content, with occasional meteors above the shoulders in the portrait. In the project artwork the bag and shield move independently from their scenery.
- The CodeChef card displays the DSA rating and global rank as text. Only the Profile link opens CodeChef. Ratings are a snapshot.
- The three project cards are animated examples built in HTML, CSS and JavaScript. The numbers marked Sample are illustrative. The research statistics come from the published paper.
- The helmet beside the trushant.dev wordmark is also the site icon. The favicon is in `assets/tr-favicon.ico` with six sizes. The SVG and WebP versions, touch icon and matching navbar logo are also included.

## Update content

- In `index.html` look for the sections `home`, `about`, `work`, `journey`, `research` and `contact`. Each project has its own article and external links. Change the headings, summaries, links and skill rows here.
- Replace `assets/profile.webp` to change the portrait. Update the `.portrait-sky` clip path in the CSS to fit the new silhouette. The original dimensions are 469 × 532. The three résumé links and both paper links open Google Drive. To change them, replace each corresponding URL in `index.html`. The certificate opens as a WebP image. The archive contains no PDF files. The research preview shows the first page of the IEEE paper, including author contact information. Before publishing publicly, review the contact details and permissions for the paper preview. Check that the intended audience can open both Drive files.
- The project examples in `script.js` use the arrays `reviews`, `subscribers` and `stages`. No API keys or external data requests are needed. The hover notes are in `techNotes` in the same file. Each key matches the technology label in the HTML.
- In `script.js`, `flipTheme` controls the cube transition, `setupCoinRun` coordinates the four coins and `setupCharacters` handles hits and respawns. See `.speech` and `@keyframes call-out` in `styles.css` for the speech bubbles.
- Edit the theme variables near the top of `styles.css`. The hero uses `assets/art/meadow.webp` and `assets/art/starlake.webp`. The contact illustration uses the aligned frames in `assets/art/studio-day.webp` and `assets/art/studio-night.webp`. The cat uses the twelve poses in `assets/art/ginger-tabby.webp`. The `setupDesk` function draws the cat and monitor on two canvases and pauses them when they are offscreen.

## Hosting

For a static host, use the extracted folder containing `index.html`, `styles.css`, `script.js` and `assets/`. Paths are relative and work at the root or in a subfolder. No build step is needed. A source checkout of the managed site keeps these files together inside `dist/`. The preview is private unless its owner changes the audience.

## Credits

Trushant Rathod supplied the résumé, portrait, research and project material. The landscapes, tabby sprites and project illustrations were generated for this portfolio. The favicon and pixel characters use custom SVG artwork and a canvas animation. The project uses Jersey 10, Space Grotesk, Inter and JetBrains Mono from Fontsource. Devicon, SVG Logos, Simple Icons, Lucide and Pixelarticons provide brand and UI icons via Iconify. See `assets/licenses/` for notices. Trademarks belong to their owners.

Design references included the previews of [Spritefolio](https://www.framer.com/marketplace/templates/spritefolio/), [Respawn](https://www.framer.com/marketplace/templates/respawn/), [PLAYTRACE](https://www.framer.com/marketplace/templates/playtrace-5-0/) and [Pixel Arcade](https://www.framer.com/marketplace/templates/pixel-arcade/). The layout, code and animations were built for this portfolio.
