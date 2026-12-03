# Swipe Cleaner

A Tinder-style camera roll cleaner for iPhone. Swipe left to mark a photo or video for deletion, swipe right to keep it, then delete everything you marked in one batch.

## What it does

- Shows one photo or video at a time, newest first.
- **Swipe left** (or tap **Delete**) marks it for deletion. **Swipe right** (or tap **Keep**) keeps it.
- **Swipe up** (or tap **Skip**) to decide later. Skipped items go to the back of the pile until you close the app.
- **Undo** (yellow button) reverses your last swipe, skip or album add. You can keep pressing it to go further back.
- **▶ Videos** (top row, scroll sideways if you can't see it) shows every video still waiting for review in a grid. You can sort it newest first or biggest first. Tap one to review it, and after you swipe it you're taken back to the grid.
- Videos show a still frame. Tap to play, and tap again to pause.
- **Review** shows everything you've marked in a grid. Tap any photo to rescue it, then tap one button to delete the rest. Your iPhone asks you to confirm once for the whole batch.
- Photos you keep never come back. The app remembers them, even after you close it.
- The counter at the top shows how many you've reviewed, how many are marked, and roughly how much space they take up.
- **From: Newest ▾** lets you start from a particular month instead.
- **Choose what to review**: tap the first button at the top (it says "All photos" at first). Then tick one or more albums, including iPhone's own ones like Screenshots or Videos. Your choice is remembered.
- **Progress line**: shows how many are left to review and how many there are in total in what you've chosen.

### Organising
- **Album info on each card**: the top of the card shows which of your albums the photo is already in, or "Not in any album".
- **Hide album photos** (top row) hides anything already in one of your albums, so you only review loose photos. Tap again to show them.
- **Name a day**: tap the date at the bottom of the card (for example "Sat 12 Oct 2026 ✎") and give that day a name, like "Smith wedding". You can also put **the whole day into an album** of that name in one go. Day names live in the app only; the album appears in Photos and on your Mac.
- **Label as you go**: for sections within a day, such as the behind-the-scenes clips from a shoot. Tap **Label as you go**, pick or name a label (for example "Smith shoot · BTS"), then swipe as normal. Every photo you **keep** is also added to that album, while deleted and skipped ones aren't. Tap the blue "Labelling: …" button to stop. Undo takes the photo back out of the album.
- **＋ Album** adds the current photo to one of your albums, or a new one, in the Photos app. It then counts as kept. With iCloud Photos switched on (Settings › your name › iCloud › Photos), these albums show up on your Mac and iPad automatically.
- After the first use, a **＋ [album name]** button files photos into the same album with one tap.
- **Undo** after adding to an album also takes the photo back out of that album.
- **Save to Files** copies the original file into a folder you choose, for example in iCloud Drive. That folder then shows up in Finder on your Mac. The first time, iPhone asks you to pick the folder. **Press and hold** the button to change folders. Saving makes a copy: the photo stays in your library until you swipe it left.

### Good to know
- **Deleted items go to Recently Deleted for 30 days** (an iPhone rule). The space only comes back once you empty it: Photos › Albums › Recently Deleted.
- The storage number is an **estimate**. Apple doesn't give apps exact file sizes cheaply, so the app works it out from the photo's resolution or the video's length.
- The app has no internet features of its own. Photos only leave your phone through iCloud (albums, and Files folders in iCloud Drive), as they normally would.
- **Why labels are albums**: Apple doesn't let apps add captions or keywords to photos in your library. Albums are the only kind of label that shows up in Photos and syncs to your Mac.
- **Albums need Full Access** to Photos (Settings › Expo Go › Photos › Full Access). "Limited" access isn't enough for albums.
- **Saving to iCloud Drive and also keeping the photo in iCloud Photos uses your iCloud storage twice.** Saving to Files makes most sense for things you then delete from your library.
- You need to pick the Files folder again each time you reopen the app. iPhone only lets an app reuse the folder while it stays open.

---

## Running it on your iPhone from Windows (free, using Expo Go)

**Expo Go** is a free App Store app that runs apps you're building without installing them properly. Your PC sends the app to your phone over Wi-Fi.

### One-time setup
1. **Install Node.js** (the engine that runs the developer tools) from https://nodejs.org. Choose the "LTS" version and click Next through the installer.
2. **Install Git** (the tool that downloads code from GitHub) from https://git-scm.com/download/win.
3. **Install Expo Go** on your iPhone from the App Store.
4. Open **PowerShell** (press Start, type "PowerShell", press Enter) and run these one at a time:
   ```powershell
   git clone https://github.com/leiphotographycollective/vidddedit.git
   cd vidddedit
   git checkout claude/intelligent-pascal-vhehin
   cd swipe-cleaner
   npm install
   ```
   `npm install` downloads the libraries the app uses. It takes a minute or two.

### Every time you want to use it
1. In PowerShell, inside the `swipe-cleaner` folder, run:
   ```powershell
   npx expo start
   ```
2. A QR code appears. Open your iPhone's **Camera app**, point it at the code, and tap the link. The app opens in Expo Go.
3. Allow access to **All Photos** when asked.

Your PC and iPhone need to be on the **same Wi-Fi**. If the phone can't connect, stop the command (Ctrl + C) and run `npx expo start --tunnel` instead.

### If something goes wrong
- **"Project is incompatible with this version of Expo Go"**: this app is built on Expo SDK 58. The App Store version of Expo Go only supports the latest SDK. If Expo has released a newer one since, the project needs a quick upgrade.
- **Only some photos show up**: you chose "Limited Access". Tap the yellow banner, or go to Settings › Expo Go › Photos › Full Access.

---

## Making it a real app on your home screen (optional, costs money)

Expo Go needs your PC running each time. To install Swipe Cleaner as its own app:
- You need an **Apple Developer account** (US$99 / £79 a year). There's no way around this from Windows.
- Expo's cloud service then builds the app for you, so you don't need a Mac: `npx eas-cli@latest build --platform ios --profile preview`.

Only worth it if you find yourself using the app regularly.

---

## How the code is organised

| File | What it does |
| --- | --- |
| `App.tsx` | The main screen. Asks for photo access, runs the swipe pile, the counter, Undo and the buttons. |
| `src/SwipeCard.tsx` | The draggable card, including the swipe animation and video playback. |
| `src/ReviewScreen.tsx` | The grid of marked items and the batch delete button. |
| `src/MonthPicker.tsx` | The "start from a month" list. |
| `src/SourcePicker.tsx` | The "what to review" album list (tick one or more). |
| `src/AlbumSheet.tsx` | The "Add to album" list, including making a new album. |
| `src/VideoGallery.tsx` | The scrollable grid of videos still to review. |
| `src/media.ts` | Everything that talks to the photo library and Files: loading photos, albums, saving to folders, estimating size, deleting. |
| `src/storage.ts` | Saves your progress (what you've kept and marked) on the phone. |
| `app.json` | App settings: name, and the message iPhone shows when asking for photo access. |

Built with Expo SDK 58, `expo-media-library` (photo access), `expo-video` (video playback), `expo-image` (fast photo display), `react-native-gesture-handler` and `react-native-reanimated` (smooth swiping), AsyncStorage (remembering progress), `expo-file-system` (saving to a Files folder) and `expo-sharing` (the share sheet backup).
