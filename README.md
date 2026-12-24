# PlantPal

An offline-first app for Android and the web ([plantpal-app.expo.app](https://plantpal-app.expo.app)) that tells you when your house plants need water. It uses the same open-source pieces as Wayspent: Expo / React Native, SQLite on the device, and Supabase for accounts and sync.

## How it works
- **Offline first:** every screen reads and writes the SQLite database on the phone. Photos are files in the app's own folder.
- **Schedule** (`src/lib/care.ts`): the plant type's interval × pot size × season × position × heater. An interval advised by AI is used instead when there is one. The schedule is calculated when it is shown, so it follows the season by itself.
- **Reminders** (`src/lib/reminders.ts`): planned on the phone for the next 60 days, one a day at most, so they arrive with the app closed and without internet. They are planned again after every change and pause during a holiday. Watering only.
- **AI** (`src/lib/ai.ts`, `src/lib/prompts.ts`): care suggestions, a health check from a photo, values for unknown plant types, and advice per plant for a holiday. It uses Google Gemini with your own free key.
- **Plant recognition** (`src/lib/plantnet.ts`): Pl@ntNet with your own free key.

- **Import** (`src/lib/importFile.ts`, `src/lib/import.ts`): reads the file from "Export my plants" in the web app's Settings. Ids are derived from the web app's ids, so importing again updates plants instead of doubling them.

- **Accounts and sync** (`src/lib/auth.tsx`, `src/lib/sync.ts`): everyone signs in and sees only their own plants, which the database enforces with row level security. Changes go to an outbox, are pushed when online, and then changes from other devices are pulled in. The most recent edit wins. Signing out removes the account's data from the device once everything has been sent.
- **Web**: the same screens. Phone-only parts have a browser version: `files.web.ts` (photos in IndexedDB), `reminders.web.ts` (none), `dialog.tsx`. The database works in one tab at a time.

Both keys are entered in Settings and stored encrypted on the phone, or in the browser. They are not in the code, not in the APK and never synced.

## Server: Supabase
1. Create a free project at supabase.com.
2. Run [supabase/schema.sql](supabase/schema.sql): `npx supabase db query --remote=<ref> -f supabase/schema.sql`. It can be run again safely.
3. Apply the account settings in [supabase/config.toml](supabase/config.toml): `npx supabase config push --remote=<ref>`.
4. Copy `.env.example` to `.env` and fill in the project URL, the publishable key and the web address. Rebuild.

Supabase's own mail service only reaches members of the Supabase team, twice an hour. Add an SMTP service before relying on password resets for other people. Free projects pause after a week without use.

Without `.env` the app has no accounts and everything stays on one device.

## Publish the web version
```powershell
npx expo export --platform web --clear
npx eas-cli deploy --prod
```

## Build the APK (Windows)
The project path must contain only ASCII characters.

```powershell
$env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot"
$env:ANDROID_HOME="C:\Android\sdk"
$env:GRADLE_USER_HOME="C:\Android\gradle"
$env:JAVA_TOOL_OPTIONS="-Djdk.net.unixdomain.tmpdir=C:\Android\tmp -Djava.io.tmpdir=C:\Android\tmp"
npx expo prebuild --platform android --no-install
# Windows: CMake 3.31 or newer handles paths over 260 characters (3.22 fails with "Filename longer than 260 characters")
"sdk.dir=C\:\\Android\\sdk`ncmake.dir=C\:\\Android\\sdk\\cmake\\3.31.6" | Set-Content android\local.properties -Encoding ascii
cd android; .\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The APK is `android/app/build/outputs/apk/release/app-release.apk`. It is signed with the debug key, which is fine for your own phones. Google Play needs a real upload key.

## Tests
```powershell
npx tsc --noEmit
npm test
```
