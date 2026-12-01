import { mkdir, access, writeFile, chmod } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
const directory = path.resolve(".signing");
await mkdir(directory, { recursive: true, mode: 0o700 });
const properties =
  process.env.POLE_SIGNING_PROPERTIES ||
  path.join(directory, "android.properties");
const key = path.join(directory, "pole-release.p12");
const run = (command, args, env = process.env) => {
  const r = spawnSync(command, args, { stdio: "inherit", env, shell: false });
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error(`${command} failed (${r.status})`);
};
try {
  await access(properties);
} catch {
  if (process.env.POLE_SIGNING_PROPERTIES)
    throw Error("POLE_SIGNING_PROPERTIES file not found");
  try {
    await access(key);
    throw Error(
      "Keystore exists without properties. Restore its password instead of replacing the key.",
    );
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const password = randomBytes(32).toString("hex");
  const executable = process.env.JAVA_HOME
    ? path.join(
        process.env.JAVA_HOME,
        "bin",
        process.platform === "win32" ? "keytool.exe" : "keytool",
      )
    : "keytool";
  run(
    executable,
    [
      "-genkeypair",
      "-noprompt",
      "-storetype",
      "PKCS12",
      "-keystore",
      key,
      "-alias",
      "pole",
      "-keyalg",
      "RSA",
      "-keysize",
      "3072",
      "-validity",
      "10000",
      "-dname",
      "CN=Pole personal release",
      "-storepass:env",
      "POLE_SIGNING_PASSWORD",
      "-keypass:env",
      "POLE_SIGNING_PASSWORD",
    ],
    { ...process.env, POLE_SIGNING_PASSWORD: password },
  );
  await writeFile(
    properties,
    `storeFile=../.signing/pole-release.p12\nstorePassword=${password}\nkeyPassword=${password}\nkeyAlias=pole\n`,
    { mode: 0o600, flag: "wx" },
  );
  await chmod(key, 0o600);
  console.log(
    "Created a private release key in .signing/. Back up that directory privately for future updates.",
  );
}
const extra = process.env.JAVA_HOME
  ? [`-Dorg.gradle.java.home=${process.env.JAVA_HOME}`]
  : [];
const args = [
  "-p",
  "android",
  ":app:assembleRelease",
  "--no-daemon",
  "--max-workers=1",
  "-Dorg.gradle.jvmargs=-Xmx1024m",
  ...extra,
];
if (process.platform === "win32")
  run("cmd", ["/c", "android\\gradlew.bat", ...args]);
else run("bash", ["android/gradlew", ...args]);
console.log(
  "Signed APK: android/app/build/outputs/apk/release/app-release.apk",
);
