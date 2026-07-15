"use client";

import { Mode } from "@/lib/api";
import Logo from "@/components/Logo";

export default function Landing({
  modes,
  mode,
  setMode,
  idea,
  setIdea,
  onStart,
}: {
  modes: Mode[];
  mode: string;
  setMode: (m: string) => void;
  idea: string;
  setIdea: (v: string) => void;
  onStart: () => void;
}) {
  const examples = [
    "一个番茄钟计时器",
    "个人记账应用，能记录收支并统计",
    "一个待办清单，支持标记完成",
  ];

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-2xl">
        {/* 标题 */}
        <div className="mb-10 text-center">
          <div className="mb-3 flex justify-center text-ink">
            <Logo size={56} />
          </div>
          <h1 className="text-4xl font-semibold tracking-tight text-ink">atoms demo</h1>
          <p className="mt-3 text-lg text-sub">用一句话，生成可运行的应用</p>
        </div>

        {/* 输入卡 */}
        <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
          <textarea
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onStart();
            }}
            placeholder="描述你想要的应用…（⌘/Ctrl + Enter 开始）"
            className="h-28 w-full resize-none text-base outline-none placeholder:text-sub"
            autoFocus
          />

          <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
            {/* 模式选择 */}
            <div className="flex gap-1.5">
              {modes.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMode(m.id)}
                  title={m.desc}
                  className={`rounded-lg px-3 py-1.5 text-sm transition ${
                    mode === m.id
                      ? "bg-ink text-white"
                      : "border border-line text-sub hover:text-ink"
                  }`}
                >
                  {m.icon} {m.name}
                </button>
              ))}
            </div>

            <button
              onClick={onStart}
              disabled={!idea.trim()}
              className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 disabled:opacity-30"
            >
              开始生成 →
            </button>
          </div>
        </div>

        {/* 示例 */}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {examples.map((ex) => (
            <button
              key={ex}
              onClick={() => setIdea(ex)}
              className="rounded-full border border-line px-3 py-1.5 text-sm text-sub transition hover:border-ink hover:text-ink"
            >
              {ex}
            </button>
          ))}
        </div>

        {/* 模式说明 */}
        <div className="mt-8 text-center text-xs text-sub">
          {modes.find((m) => m.id === mode)?.desc}
        </div>
      </div>
    </div>
  );
}
