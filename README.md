<img src="docs/icon.png" width="96" alt="">

# Oh Snap. An Orca.

A Firefox add-on that opens 3D models from **MakerWorld**, **Printables** and **Thingiverse** in **Snapmaker Orca**, and
leaves Bambu Studio's print settings behind on the way.

<a href="https://addons.mozilla.org/firefox/addon/oh-snap-an-orca/"><img src="docs/get-the-addon.svg" width="172" alt="Get the add-on for Firefox"></a>

| Site | What you get |
| --- | --- |
| MakerWorld | **Open in Bambu Studio** becomes **Open in Snapmaker Orca**. You get just the model, as an STL or a tidied 3MF, without Bambu's print settings |
| Printables | The **Slice** button opens Snapmaker Orca |
| Thingiverse | A **Snapmaker Orca** button beside each model file, and one beside **Download all files** |

Unofficial. Not made or endorsed by Snapmaker, Bambu Lab, Prusa, MakerBot or Mozilla.

- [Install](#install)
- [MakerWorld, step by step](#makerworld-step-by-step)
- [Printables and Thingiverse](#printables-and-thingiverse)
- [If something goes wrong](#if-something-goes-wrong)
- [How it works, and what I learned](#how-it-works-and-what-i-learned)

## Install

You need Firefox 142 or newer and [Snapmaker Orca](https://github.com/Snapmaker/OrcaSlicer/releases). Everything here was
checked on Windows 11 with Snapmaker Orca 2.4.3.

1. Open [Oh Snap. An Orca. on Firefox Add-ons](https://addons.mozilla.org/firefox/addon/oh-snap-an-orca/) and click **Add to Firefox**.
2. Confirm with **Add**.
3. Reload any model pages you already have open.

Firefox keeps the add-on up to date by itself.

## MakerWorld, step by step

MakerWorld needs a few more steps than the other sites the first time. After that it's one click.

### 1. Log in to MakerWorld

MakerWorld only hands out files to people who are logged in.

### 2. Choose Open in Snapmaker Orca

![A MakerWorld model page with the button reading Open in Snapmaker Orca](docs/1-makerworld-button.png)

MakerWorld puts the action you used last on the light green button and keeps the others behind the small arrow beside it. If yours says
**Download 3MF**, click the arrow and pick **Open in Snapmaker Orca**. **Download 3MF** itself is untouched: it still saves the original
Bambu Studio file.

### 3. The first time, tell Firefox to open the file

The model arrives as a normal Firefox download, and a message in the corner says what you got.

![The message after a download, saying the file stays a 3MF to keep its parts or colours](docs/2-message.png)

The first time, nothing else happens. That's expected: Firefox saves files and waits. Open the downloads list, **right-click the file**
and choose **Always Open Similar Files**.

![Firefox's downloads list with Always Open Similar Files in the right-click menu](docs/3-always-open.png)

Firefox remembers this per file type, so **do it once for an STL and once for a 3MF**. From then on each model opens in Orca by itself.

> [!NOTE]
> "Always open" uses whichever app Windows uses for that file type. If the wrong one opens, right-click any `.stl` file in File Explorer,
> choose **Open with > Choose another app**, pick Snapmaker Orca and set it as the default. Do the same for `.3mf`.

### 4. Slice it

![The cat bread clip open in Snapmaker Orca with both colours and no warnings](docs/4-in-orca.png)

The model opens with your own printer, filament and process settings.

### STL or 3MF?

MakerWorld's files are Bambu Studio projects. Opened as they are, they bring Bambu's printer and process settings with them, replace yours and
set off this warning:

![Snapmaker Orca warning that some values have been replaced](docs/5-bambu-warning.png)

So the add-on takes the model out first:

| The project has | You get | Why |
| --- | --- | --- |
| One part, no painted colours | **STL** | Nothing but the shape |
| Several parts or plates, or painted colours | **3MF** without the print settings | An STL would merge the parts into one and lose the colours |

Good to know:

- **Colours** are kept as filament numbers. The clip above uses filament 1 for the body and filament 2 for the markings, shown in whatever colours your
  filaments are set to.
- **Several plates:** Orca puts the parts in the wrong places. Press **A** to arrange them. The message reminds you when this applies.
- **Painted supports and seams** are left behind when a model becomes an STL, so turn on supports in Orca if it needs them.
- **Infill, walls, layer heights and other settings** chosen by the designer are gone too. If the page recommends something, set it yourself.
- **Want the whole Bambu project?** Untick **MakerWorld: model only** in the add-on's popup.

![The add-on's popup with its two switches](docs/6-popup.png)

## Printables and Thingiverse

Click the button and Orca downloads the file itself. The first time, Firefox asks which app to use: choose **Snapmaker Orca** and tick the box to always
use it.

**If Firefox asks about a `prusaslicer` or `bambustudio` link, choose Snapmaker Orca there too.** Some buttons start the other slicer in a way
Firefox doesn't let an add-on change. Snapmaker Orca understands those links, so the result is the same. You can change these choices later in
**Settings > General > Applications**.

On Thingiverse, the large button beside **Download all files** lists the thing's models if there are several.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| "Firefox has not given this add-on access to MakerWorld's files yet" | Click the add-on's icon, then **Allow MakerWorld downloads**, and try again |
| The file downloads but doesn't open | Right-click it in the downloads list and choose **Always Open Similar Files**. Clicking the button again only downloads a second copy |
| Another app opens | Make Snapmaker Orca the Windows default for `.stl` and `.3mf` files, see step 3 |
| "Could not take out the Bambu settings" | The add-on couldn't read that file and opened the original instead. Please [open an issue](https://github.com/mversion/oh-snap-an-orca/issues) with a link to the model |
| Your filament colours changed | You opened an original Bambu project, which brings its own. Set them back in Orca. Files from the add-on don't do this |
| "Thingiverse has not loaded the file list" | Reload the page and click again |
| The buttons still name another slicer | Reload the page, and check that **Open models in Snapmaker Orca** is ticked in the popup |

## Privacy

The add-on collects nothing and has no server. It runs only on the three sites, and talks only to their own file servers
(`makerworld.bblmw.com`, `api.thingiverse.com`, `cdn.thingiverse.com`) when you click a button. MakerWorld files are converted inside
Firefox. Your two switches are saved with Firefox's add-on settings.

## How it works, and what I learned

There's no build step: `extension` is exactly what ships.

| File | Job |
| --- | --- |
| `intercept.js` | Runs in the Printables and MakerWorld pages, catches links to other slicers and points them at Snapmaker Orca |
| `labels.js` | Renames the sites' slicer buttons |
| `sites.js` | Messages, the MakerWorld download and the Thingiverse buttons |
| `thingiverse.js` | Passes on the file list Thingiverse's page loads for itself |
| `background.js` | Fetches files and final download addresses |
| `model.js` | Reads a 3MF and writes an STL, or the 3MF without its print settings |

Notes for anyone building something similar:

- **Orca's links only take web addresses.** `snapmaker-orca://open?file=` works with `https://`. A `file://` address is fetched and then reported as a failed
  download, because Orca expects an HTTP "200 OK". That's why MakerWorld models go through Firefox's downloads.
- **"Load Geometry Only" isn't enough.** With Orca's Load Behaviour preference set to that, a Bambu 3MF still shows the warning about replaced values. The settings have to come out
  of the file.
- **A 3MF without settings gets centred as one group.** Orca keeps the plates but ignores where the parts were, hence pressing A.
- **Firefox doesn't tell pages about app links.** Chrome fires the Navigation API's `navigate` event for `location.href = "prusaslicer://..."`. Firefox (162) doesn't, so those links
  can't be redirected there.
- **New site access isn't granted on update.** Firefox keeps the access from the first install when a later version adds a host. Check `permissions.contains()` and offer a button, and
  test upgrades as well as fresh installs.
- **Thingiverse's file list needs a sign-in token**, so a separate request gets a 401. The add-on listens for the list the page has already loaded and never reads the token.

To try your own changes, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and choose `extension/manifest.json`. Click **Reload**
there after each change, and check it with `npx web-ext lint -s extension`. Firefox removes a temporary add-on when it closes.

## Thanks

To [BTran1234's Chrome extension](https://github.com/BTran1234/snapmaker-orca-button), which gave me the idea. Someone on Reddit asked
BTran1234 for a Firefox version, and after waiting 5 days I decided to build my own, with thanks to [Claude](https://claude.com/claude-code). It shares
none of the original's code.

The model in the screenshots is [Cat bread clip](https://makerworld.com/en/models/1449912-cat-bread-clip) by Laborek 3d, released to the public domain.

## Licence

[MIT](LICENSE)
