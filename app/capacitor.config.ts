import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.tocfl.luyenthi",
  appName: "TOCFL 練習",
  webDir: "out",
  server: { androidScheme: "https" },
  ios: { contentInset: "automatic" },
};

export default config;
