module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#18181b", // 主文字
        sub: "#71717a", // 次级文字
        line: "#e4e4e7", // 边框/分隔
        soft: "#f4f4f5", // 浅背景
        accent: "#18181b", // 强调色=黑（简约）
      },
    },
  },
  plugins: [],
};
