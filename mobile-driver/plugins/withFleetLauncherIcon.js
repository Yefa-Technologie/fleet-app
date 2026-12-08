const fs = require("node:fs/promises");
const path = require("node:path");
const { withFinalizedMod } = require("expo/config-plugins");

module.exports = function withFleetLauncherIcon(config) {
  return withFinalizedMod(config, ["android", async (androidConfig) => {
    const res = path.join(androidConfig.modRequest.platformProjectRoot, "app/src/main/res");
    const drawable = path.join(res, "drawable");
    await fs.mkdir(drawable, { recursive: true });
    await fs.writeFile(path.join(drawable, "fleet_launcher_foreground.xml"), `<?xml version="1.0" encoding="utf-8"?>
<inset xmlns:android="http://schemas.android.com/apk/res/android"
    android:drawable="@mipmap/ic_launcher_foreground"
    android:inset="22%" />
`);

    for (const name of ["ic_launcher.xml", "ic_launcher_round.xml"]) {
      const file = path.join(res, "mipmap-anydpi-v26", name);
      const xml = await fs.readFile(file, "utf8");
      await fs.writeFile(file, xml.replace("@mipmap/ic_launcher_foreground", "@drawable/fleet_launcher_foreground"));
    }
    return androidConfig;
  }]);
};
