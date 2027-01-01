// Native project settings that live outside www/ -- run after `npx cap add` / `npx cap sync` (the
// `npm run cap:sync` script does). The ios/ and android/ projects aren't kept in git, so this is how
// these settings come back on a fresh checkout. Safe to run more than once.
//
//   altiro:// links open the app -- how Strava's sign-in, and the "Open Altiro" button shown after
//   confirming an email, hand the user back to the store app (see handleAppLink in www/index.html).
//   iOS permission text (Photos, for saving workout cards; the camera, for pictures of an exercise; location, for GPS runs) and background location.
//   Apple Health (iOS) and Health Connect (Android), for runs and workouts from any watch and daily steps:
//   the HealthKit entitlement and its permission text; on Android only the five health permissions Altiro
//   reads (the plugin declares dozens), Android 8+ (Health Connect's minimum) and the privacy policy link
//   Health Connect shows on its permission screen.
//   Portrait only on phones: turning the phone sideways doesn't turn the app.
//   iPhone only, for now: an iPad runs the iPhone app as it is (the App Store then needs no iPad screenshots,
//   and reviewers don't test it as an iPad app). No encryption of its own beyond HTTPS (so App Store Connect
//   doesn't ask about export compliance on every upload).
//   The version and build number, when the cloud build gives them (ALTIRO_VERSION_NAME, ALTIRO_BUILD_NUMBER).
const fs = require('fs');
const path = require('path');
const root = process.env.ALTIRO_NATIVE_ROOT || path.join(__dirname, '..');
const SCHEME = 'altiro';
let changed = 0;

const plist = path.join(root, 'ios', 'App', 'App', 'Info.plist');
if(fs.existsSync(plist)){
  let s = fs.readFileSync(plist, 'utf8');
  if(!s.includes(`<string>${SCHEME}</string>`)){
    const entry = `\t<key>CFBundleURLTypes</key>\n\t<array>\n\t\t<dict>\n\t\t\t<key>CFBundleURLName</key>\n\t\t\t<string>com.altiro.app</string>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n\t\t\t\t<string>${SCHEME}</string>\n\t\t\t</array>\n\t\t</dict>\n\t</array>\n`;
    s = s.replace(/<\/dict>\s*<\/plist>\s*$/, entry + '</dict>\n</plist>\n');
    fs.writeFileSync(plist, s); changed++;
    console.log('iOS: added the altiro:// URL scheme to Info.plist');
  } else console.log('iOS: altiro:// URL scheme already set');
  // Permission text iOS shows in its prompts (the App Store requires each one): Photos, for "Save to
  // Photos" on the workout card (@capacitor-community/media); location, for tracking runs with GPS
  // (@capacitor-community/background-geolocation).
  const TEXT_KEYS = {
    NSPhotoLibraryAddUsageDescription: 'Altiro saves your workout cards to Photos so you can share them.',
    NSPhotoLibraryUsageDescription: 'Altiro saves your workout cards to Photos so you can share them.',
    NSCameraUsageDescription: 'Altiro uses the camera when you take a picture of an exercise, to remember how it is set up.',
    NSLocationWhenInUseUsageDescription: 'Altiro uses your location to map and measure your runs, and for your local weather.',
    NSLocationAlwaysAndWhenInUseUsageDescription: 'Altiro keeps tracking a run you started while your phone is locked, so the whole run is measured.',
    NSHealthShareUsageDescription: 'Altiro reads your workouts and steps from Apple Health, so runs from your watch count toward your plan.',
    NSHealthUpdateUsageDescription: 'Altiro only reads from Apple Health. It never writes to it.',
  };
  s = fs.readFileSync(plist, 'utf8');
  const missing = Object.keys(TEXT_KEYS).filter(k=> !s.includes(`<key>${k}</key>`));
  if(missing.length){
    const entry = missing.map(k=> `\t<key>${k}</key>\n\t<string>${TEXT_KEYS[k]}</string>\n`).join('');
    s = s.replace(/<\/dict>\s*<\/plist>\s*$/, entry + '</dict>\n</plist>\n');
    fs.writeFileSync(plist, s); changed++;
    console.log('iOS: added permission text to Info.plist: ' + missing.join(', '));
  } else console.log('iOS: permission text already set');
  // GPS keeps coming in with the screen locked during a run.
  s = fs.readFileSync(plist, 'utf8');
  if(!/<key>UIBackgroundModes<\/key>\s*<array>[\s\S]*?<string>location<\/string>/.test(s)){
    if(/<key>UIBackgroundModes<\/key>\s*<array>/.test(s)) s = s.replace(/(<key>UIBackgroundModes<\/key>\s*<array>)/, '$1\n\t\t<string>location</string>');
    else s = s.replace(/<\/dict>\s*<\/plist>\s*$/, '\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>location</string>\n\t</array>\n</dict>\n</plist>\n');
    fs.writeFileSync(plist, s); changed++;
    console.log('iOS: allowed location in the background (for runs being tracked)');
  } else console.log('iOS: background location already allowed');
  // Portrait only on iPhone (UISupportedInterfaceOrientations~ipad, iPad's own list, is left as it is).
  s = fs.readFileSync(plist, 'utf8');
  const PORTRAIT = '\t<key>UISupportedInterfaceOrientations</key>\n\t<array>\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t</array>\n';
  const phoneList = /\t?<key>UISupportedInterfaceOrientations<\/key>\s*<array>([\s\S]*?)<\/array>\n?/;
  const m = s.match(phoneList);
  if(!m || m[1].replace(/\s+/g, '')!=='<string>UIInterfaceOrientationPortrait</string>'){
    s = m ? s.replace(phoneList, PORTRAIT) : s.replace(/<\/dict>\s*<\/plist>\s*$/, PORTRAIT + '</dict>\n</plist>\n');
    fs.writeFileSync(plist, s); changed++;
    console.log('iOS: iPhone kept in portrait');
  } else console.log('iOS: iPhone already portrait only');
  // Apple Health: the HealthKit entitlement (Xcode's "HealthKit" capability), set up without Xcode.
  const ent = path.join(root, 'ios', 'App', 'App', 'App.entitlements');
  // Sign in with Apple, in Apple's own sheet (the AppleSignIn plugin): the "Sign in with Apple" entitlement too.
  if(!fs.existsSync(ent) || !fs.readFileSync(ent, 'utf8').includes('com.apple.developer.healthkit') || !fs.readFileSync(ent, 'utf8').includes('com.apple.developer.applesignin')){
    fs.writeFileSync(ent, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>com.apple.developer.healthkit</key>
\t<true/>
\t<key>com.apple.developer.healthkit.access</key>
\t<array/>
\t<key>com.apple.developer.applesignin</key>
\t<array>
\t\t<string>Default</string>
\t</array>
</dict>
</plist>
`); changed++;
    console.log('iOS: added the HealthKit and Sign in with Apple entitlements (App.entitlements)');
  } else console.log('iOS: HealthKit and Sign in with Apple entitlements already set');
  // No encryption of its own (only Apple's HTTPS): App Store Connect stops asking at every upload.
  s = fs.readFileSync(plist, 'utf8');
  if(!s.includes('<key>ITSAppUsesNonExemptEncryption</key>')){
    s = s.replace(/<\/dict>\s*<\/plist>\s*$/, '\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>\n</dict>\n</plist>\n');
    fs.writeFileSync(plist, s); changed++;
    console.log('iOS: no export-compliance question (uses only standard HTTPS)');
  } else console.log('iOS: export compliance already answered');
  const pbx = path.join(root, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
  if(fs.existsSync(pbx)){
    let p = fs.readFileSync(pbx, 'utf8');
    // iPhone only (TARGETED_DEVICE_FAMILY 1; "1,2" is iPhone and iPad).
    if(/TARGETED_DEVICE_FAMILY = "1,2";/.test(p)){
      p = p.replace(/TARGETED_DEVICE_FAMILY = "1,2";/g, 'TARGETED_DEVICE_FAMILY = 1;');
      fs.writeFileSync(pbx, p); changed++;
      console.log('iOS: iPhone only (an iPad runs the iPhone app)');
    } else console.log('iOS: device family already set');
    // The version people see, and the build number (each upload needs a higher one).
    const ver = process.env.ALTIRO_VERSION_NAME, num = process.env.ALTIRO_BUILD_NUMBER;
    if(ver){
      if(!/^\d+(\.\d+){1,2}$/.test(ver)) throw new Error('iOS: the version should look like 1.0.0, not ' + ver);
      p = p.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${ver};`); fs.writeFileSync(pbx, p); changed++;
      console.log('iOS: version ' + ver);
    }
    if(num){
      if(!/^\d+$/.test(num)) throw new Error('iOS: the build number should be a whole number, not ' + num);
      p = p.replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${num};`); fs.writeFileSync(pbx, p); changed++;
      console.log('iOS: build number ' + num);
    }
    if(!p.includes('CODE_SIGN_ENTITLEMENTS')){
      p = p.replace(/(\n(\t+)INFOPLIST_FILE = App\/Info\.plist;)/g, '\n$2CODE_SIGN_ENTITLEMENTS = App/App.entitlements;$1');
      if(!p.includes('CODE_SIGN_ENTITLEMENTS')) throw new Error("iOS: couldn't find the App target's build settings");
      fs.writeFileSync(pbx, p); changed++;
      console.log('iOS: the App target signs with App.entitlements');
    } else console.log('iOS: entitlements already in the build settings');
  }
} else console.log('iOS: no ios/ project here (run `npx cap add ios` first) -- skipped');

const manifest = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if(fs.existsSync(manifest)){
  let s = fs.readFileSync(manifest, 'utf8');
  if(!s.includes(`android:scheme="${SCHEME}"`)){
    const filter = `\n            <intent-filter>\n                <action android:name="android.intent.action.VIEW" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <category android:name="android.intent.category.BROWSABLE" />\n                <data android:scheme="${SCHEME}" />\n            </intent-filter>\n`;
    // Into MainActivity, right after its launcher intent-filter.
    s = s.replace(/(<category android:name="android\.intent\.category\.LAUNCHER" \/>\s*<\/intent-filter>)/, `$1${filter}`);
    if(!s.includes(`android:scheme="${SCHEME}"`)) throw new Error("Android: couldn't find MainActivity's launcher intent-filter");
    fs.writeFileSync(manifest, s); changed++;
    console.log('Android: added the altiro:// intent filter to AndroidManifest.xml');
  } else console.log('Android: altiro:// intent filter already set');
  // The phone's camera app, for a picture of an exercise: Android 11+ tells an app about it only when asked for here.
  // (It's the camera app that takes it: no camera permission of Altiro's own.)
  s = fs.readFileSync(manifest, 'utf8');
  if(!s.includes('android.media.action.IMAGE_CAPTURE')){
    const ask = '        <intent>\n            <action android:name="android.media.action.IMAGE_CAPTURE" />\n        </intent>\n';
    s = /<queries>/.test(s) ? s.replace(/<queries>\n?/, m=> m.replace(/\n?$/, '\n') + ask) : s.replace(/<\/manifest>\s*$/, `    <queries>\n${ask}    </queries>\n</manifest>\n`);
    fs.writeFileSync(manifest, s); changed++;
    console.log('Android: can open the camera app');
  } else console.log('Android: camera app already asked for');
  // Android App Links: Google's and Apple's sign-in come back to https://getaltiro.app/auth-callback.html, and
  // with this the phone opens the app straight from that address -- no "Continue to Altiro?" question from
  // Chrome -- once Android has checked getaltiro.app/.well-known/assetlinks.json (the app's signing keys).
  // Only that one page: the rest of the website stays the website. (The page's altiro:// link stays as the
  // fallback, for a phone that hasn't checked yet.)
  s = fs.readFileSync(manifest, 'utf8');
  if(!s.includes('android:host="getaltiro.app"')){
    const links = `\n            <intent-filter android:autoVerify="true">\n                <action android:name="android.intent.action.VIEW" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <category android:name="android.intent.category.BROWSABLE" />\n                <data android:scheme="https" android:host="getaltiro.app" android:path="/auth-callback.html" />\n            </intent-filter>\n`;
    s = s.replace(/(<data android:scheme="altiro" \/>\s*<\/intent-filter>)/, `$1${links}`);
    if(!s.includes('android:host="getaltiro.app"')) throw new Error("Android: couldn't find the altiro:// intent-filter for the App Links one");
    fs.writeFileSync(manifest, s); changed++;
    console.log('Android: added the getaltiro.app/auth-callback.html App Link to AndroidManifest.xml');
  } else console.log('Android: getaltiro.app App Link already set');
  // Portrait only: the app's screen doesn't turn when the phone does.
  s = fs.readFileSync(manifest, 'utf8');
  const activity = /<activity\b[^>]*android:name="\.MainActivity"[^>]*>/;
  const tag = (s.match(activity) || [])[0];
  if(!tag) throw new Error("Android: couldn't find MainActivity in AndroidManifest.xml");
  if(!tag.includes('android:screenOrientation="portrait"')){
    const fixed = /android:screenOrientation="[^"]*"/.test(tag) ? tag.replace(/android:screenOrientation="[^"]*"/, 'android:screenOrientation="portrait"') : tag.replace(/<activity\b/, '<activity android:screenOrientation="portrait"');
    s = s.replace(tag, fixed);
    fs.writeFileSync(manifest, s); changed++;
    console.log('Android: kept in portrait');
  } else console.log('Android: already portrait only');
  // Health Connect: only the permissions Altiro reads. The health plugin declares many more (weight, sleep,
  // blood pressure, writes...); Google Play wants each declared health permission justified, so the rest
  // are removed from the merged manifest.
  const HEALTH_KEEP = ['READ_EXERCISE', 'READ_STEPS', 'READ_DISTANCE', 'READ_ACTIVE_CALORIES_BURNED', 'READ_TOTAL_CALORIES_BURNED'];
  const pluginManifest = path.join(root, 'node_modules', '@capgo', 'capacitor-health', 'android', 'src', 'main', 'AndroidManifest.xml');
  if(fs.existsSync(pluginManifest)){
    s = fs.readFileSync(manifest, 'utf8');
    const declared = [...new Set((fs.readFileSync(pluginManifest, 'utf8').match(/android\.permission\.health\.[A-Z0-9_]+/g) || []).map(x=> x.split('.').pop()))];
    const drop = declared.filter(x=> !HEALTH_KEEP.includes(x) && !s.includes(`android.permission.health.${x}"`));
    if(drop.length){
      if(!s.includes('xmlns:tools=')) s = s.replace(/<manifest\b/, '<manifest xmlns:tools="http://schemas.android.com/tools"');
      const lines = drop.map(x=> `    <uses-permission android:name="android.permission.health.${x}" tools:node="remove" />`).join('\n');
      s = s.replace(/(<manifest\b[^>]*>)/, `$1\n    <!-- Health Connect: only what Altiro reads (see scripts/native-config.js). -->\n${lines}`);
      fs.writeFileSync(manifest, s); changed++;
      console.log(`Android: kept ${HEALTH_KEEP.length} Health Connect permissions, removed ${drop.length} unused ones`);
    } else console.log('Android: Health Connect permissions already trimmed');
  }
  const strings = path.join(root, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  if(fs.existsSync(strings)){
    let x = fs.readFileSync(strings, 'utf8');
    if(!x.includes('health_connect_privacy_policy_url')){
      x = x.replace(/<\/resources>/, '    <string name="health_connect_privacy_policy_url">https://getaltiro.app/privacy.html#health</string>\n</resources>');
      fs.writeFileSync(strings, x); changed++;
      console.log("Android: Health Connect's privacy policy link set");
    } else console.log("Android: Health Connect's privacy policy link already set");
  }
  // Code shrinking (R8) for the store build: smaller, and what Google Play asks for (Android vitals, "DEX code
  // optimization", by Feb 2027). Each library brings its own keep rules (Capacitor's keep every plugin's
  // methods; RevenueCat's and Health Connect's keep theirs); the rules below also keep the plugin wrappers
  // and the WebView bridge, and the line numbers for crash reports (the build keeps mapping.txt to read them).
  const appGradle = path.join(root, 'android', 'app', 'build.gradle');
  if(fs.existsSync(appGradle)){
    let g = fs.readFileSync(appGradle, 'utf8');
    if(/release\s*\{[^}]*minifyEnabled false/.test(g)){
      g = g.replace(/(release\s*\{[^}]*?)minifyEnabled false([^}]*?)getDefaultProguardFile\('proguard-android\.txt'\)/,
        "$1minifyEnabled true\n            shrinkResources true$2getDefaultProguardFile('proguard-android-optimize.txt')");
      if(!/minifyEnabled true/.test(g)) throw new Error("Android: couldn't turn on code shrinking in app/build.gradle");
      fs.writeFileSync(appGradle, g); changed++;
      console.log('Android: code shrinking (R8) on for the release build');
    } else console.log('Android: code shrinking already set');
    const rules = path.join(root, 'android', 'app', 'proguard-rules.pro');
    const MARK = '# --- Altiro ---';
    let r = fs.existsSync(rules) ? fs.readFileSync(rules, 'utf8') : '';
    if(!r.includes(MARK)){
      r += `\n${MARK}
# Line numbers in crash reports (read with the build's mapping.txt).
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile
# The WebView's bridge to the app.
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
# The Capacitor plugins' own classes (their native SDKs keep what they need with their own rules).
-keep class io.capawesome.capacitorjs.plugins.** { *; }
-keep class app.capgo.plugin.** { *; }
-keep class com.revenuecat.purchases.capacitor.** { *; }
-keep class com.getcapacitor.** { *; }
`;
      fs.writeFileSync(rules, r); changed++;
      console.log('Android: keep rules for shrinking added');
    }
  }
  // Health Connect needs Android 8 (API 26) or newer.
  const vars = path.join(root, 'android', 'variables.gradle');
  if(fs.existsSync(vars)){
    let v = fs.readFileSync(vars, 'utf8');
    const m = v.match(/minSdkVersion = (\d+)/);
    if(m && +m[1] < 26){
      v = v.replace(/minSdkVersion = \d+/, 'minSdkVersion = 26');
      fs.writeFileSync(vars, v); changed++;
      console.log('Android: minimum Android version raised to 8.0 (API 26) for Health Connect');
    } else console.log('Android: minimum Android version already 8.0 or newer');
  }
} else console.log('Android: no android/ project here (run `npx cap add android` first) -- skipped');

console.log(changed ? 'Done.' : 'Nothing to change.');
