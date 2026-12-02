"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import { Markdown } from "tiptap-markdown";
import {
  AlertTriangle,
  Bold,
  Check,
  CheckSquare,
  Code,
  Copy,
  ExternalLink,
  Heading2,
  List,
  ListOrdered,
  ListPlus,
  Pin,
  Quote,
  RotateCw,
  Star,
  Trash2,
} from "lucide-react";
import { DEFAULT_CATEGORIES, type Category, type Reel } from "@/lib/types";

interface TiptapEditorProps {
  initialReel: Reel;
  isTodoMode?: boolean;
  categories?: string[];
}

type SaveState = "saved" | "saving" | "dirty" | "conflict" | "error";

interface DraftPayload {
  title: string;
  category: Category;
  one_liner: string;
  content_md: string;
  tagsText: string;
  updatedAt: number;
}

function readValidDraft(
  draftKey: string,
  serverUpdatedAtIso: string,
  serverContentMd: string
): DraftPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(draftKey);
    if (!raw) return null;
    const draft: DraftPayload = JSON.parse(raw);
    const serverUpdatedAt = new Date(serverUpdatedAtIso).getTime();
    if (draft.updatedAt > serverUpdatedAt && draft.content_md !== serverContentMd) {
      return draft;
    }
    localStorage.removeItem(draftKey);
  } catch {
    // ignore
  }
  return null;
}

function isBlankManualMemo(
  isTodoMode: boolean,
  reel: Reel,
  payload: {
    title: string;
    one_liner: string;
    content_md: string;
    tags: string[];
  }
): boolean {
  if (isTodoMode || reel.platform !== "manual") return false;
  if (reel.is_favorite || reel.is_pinned) return false;
  const t = payload.title.trim();
  const hasTitle = t !== "" && t !== "새 메모";
  return (
    !hasTitle &&
    payload.one_liner.trim() === "" &&
    payload.content_md.trim() === "" &&
    payload.tags.length === 0
  );
}

export function TiptapEditor({
  initialReel,
  isTodoMode = false,
  categories,
}: TiptapEditorProps) {
  const draftKey = `draft:${initialReel.id}`;
  const [initialDraft] = useState<DraftPayload | null>(() =>
    readValidDraft(draftKey, initialReel.updated_at, initialReel.content_md ?? "")
  );

  const categoryOptions = useMemo(() => {
    const base = categories && categories.length > 0 ? categories : [...DEFAULT_CATEGORIES];
    if (initialReel.category && !base.includes(initialReel.category)) {
      return [initialReel.category, ...base];
    }
    return base;
  }, [categories, initialReel.category]);
  const router = useRouter();
  const [reel, setReel] = useState<Reel>(initialReel);
  const reelRef = useRef<Reel>(initialReel);
  useEffect(() => {
    reelRef.current = reel;
  }, [reel]);
  const [title, setTitle] = useState(initialDraft?.title ?? initialReel.title ?? "");
  const [category, setCategory] = useState<Category>(
    initialDraft?.category ?? initialReel.category
  );
  const [oneLiner, setOneLiner] = useState(
    initialDraft?.one_liner ?? initialReel.one_liner ?? ""
  );
  const [tagsText, setTagsText] = useState(
    initialDraft?.tagsText ?? (initialReel.tags ?? []).join(", ")
  );
  const [contentMd, setContentMd] = useState(
    initialDraft?.content_md ?? initialReel.content_md ?? ""
  );

  const [saveState, setSaveState] = useState<SaveState>(
    initialDraft ? "dirty" : "saved"
  );
  const [copiedNotion, setCopiedNotion] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [sendingTodo, setSendingTodo] = useState(false);
  const [todoBanner, setTodoBanner] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState<"none" | "cursor" | "range">("none");
  const [isEditorFocused, setIsEditorFocused] = useState(false);

  const versionRef = useRef<number>(initialReel.version);
  const titleRef = useRef<HTMLTextAreaElement | null>(null);
  const oneLinerRef = useRef<HTMLTextAreaElement | null>(null);
  const dirtyRef = useRef<boolean>(Boolean(initialDraft));
  const inFlightRef = useRef<boolean>(false);
  const pendingSaveRef = useRef<boolean>(false);
  const latestPayloadRef = useRef({
    title: initialDraft?.title ?? initialReel.title ?? "",
    category: initialDraft?.category ?? initialReel.category,
    one_liner: initialDraft?.one_liner ?? initialReel.one_liner ?? "",
    content_md: initialDraft?.content_md ?? initialReel.content_md ?? "",
    tags: initialReel.tags ?? [],
  });

  const getMarkdownFromEditor = useCallback((ed: ReturnType<typeof useEditor>) => {
    if (!ed) return "";
    const storage = ed.storage as unknown as {
      markdown?: { getMarkdown: () => string };
    };
    return storage.markdown?.getMarkdown() ?? ed.getText();
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      Markdown.configure({
        html: false,
        tightLists: true,
        bulletListMarker: "-",
      }),
    ],
    content: initialDraft?.content_md ?? initialReel.content_md ?? "",
    onUpdate: ({ editor: ed }) => {
      const md = getMarkdownFromEditor(ed);
      setContentMd(md);
      dirtyRef.current = true;
      setSaveState("dirty");
    },
    onFocus: () => setIsEditorFocused(true),
    onBlur: () => setIsEditorFocused(false),
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to, empty, $from } = ed.state.selection;
      if (!empty && ed.state.doc.textBetween(from, to, "\n").trim()) {
        setSelectionMode("range");
      } else if ($from.parent.textContent.trim()) {
        setSelectionMode("cursor");
      } else {
        setSelectionMode("none");
      }
    },
  });

  // 최신 입력값 ref 동기화
  useEffect(() => {
    const parsedTags = tagsText
      .split(",")
      .map((t) => t.trim().replace(/^#/, ""))
      .filter(Boolean);

    latestPayloadRef.current = {
      title,
      category,
      one_liner: oneLiner,
      content_md: contentMd,
      tags: parsedTags,
    };
  }, [title, category, oneLiner, contentMd, tagsText]);

  useEffect(() => {
    const syncHeights = () => {
      for (const el of [titleRef.current, oneLinerRef.current]) {
        if (!el) continue;
        el.style.height = "auto";
        el.style.height = `${el.scrollHeight}px`;
      }
    };
    syncHeights();
    window.addEventListener("resize", syncHeights);
    return () => window.removeEventListener("resize", syncHeights);
  }, [title, oneLiner, isTodoMode]);

  // 1) localStorage 300ms 백업
  useEffect(() => {
    if (!dirtyRef.current) return;
    const timer = setTimeout(() => {
      const draft: DraftPayload = {
        title,
        category,
        one_liner: oneLiner,
        content_md: contentMd,
        tagsText,
        updatedAt: Date.now(),
      };
      try {
        localStorage.setItem(draftKey, JSON.stringify(draft));
      } catch {
        // ignore quota errors
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [draftKey, title, category, oneLiner, contentMd, tagsText]);

  // 저장 함수 (낙관적 락 + 직렬화)
  const persistChanges = useCallback(
    async (opts?: { forceOverwrite?: boolean; keepalive?: boolean }) => {
      if (!dirtyRef.current && !opts?.forceOverwrite) return;
      if (inFlightRef.current) {
        pendingSaveRef.current = true;
        return;
      }

      inFlightRef.current = true;
      dirtyRef.current = false;
      setSaveState("saving");

      const payload = latestPayloadRef.current;
      try {
        const res = await fetch(`/api/reels/${reel.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          keepalive: opts?.keepalive,
          body: JSON.stringify({
            expectedVersion: versionRef.current,
            forceOverwrite: opts?.forceOverwrite ?? false,
            ...payload,
          }),
        });

        if (res.status === 409) {
          setSaveState("conflict");
          return;
        }

        if (!res.ok) {
          dirtyRef.current = true;
          setSaveState("error");
          return;
        }

        const data = await res.json();
        if (data.reel) {
          versionRef.current = data.reel.version;
          setReel(data.reel);
        }
        if (!dirtyRef.current && !pendingSaveRef.current) {
          setSaveState("saved");
          try {
            localStorage.removeItem(draftKey);
          } catch {
            // ignore
          }
        }
      } catch {
        dirtyRef.current = true;
        setSaveState("error");
      } finally {
        inFlightRef.current = false;
        if (pendingSaveRef.current) {
          pendingSaveRef.current = false;
          dirtyRef.current = true;
          void persistChanges();
        }
      }
    },
    [draftKey, reel.id]
  );

  // 2) 800ms Debounce 자동 저장
  useEffect(() => {
    if (!dirtyRef.current) return;
    const timer = setTimeout(() => {
      void persistChanges();
    }, 800);
    return () => clearTimeout(timer);
  }, [title, category, oneLiner, contentMd, tagsText, persistChanges]);

  // 3) iOS Safari 백그라운드 전환 시 keepalive flush + 빈 수동 메모 이탈 시 자동 삭제
  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === "hidden" && dirtyRef.current) {
        if (isBlankManualMemo(isTodoMode, reelRef.current, latestPayloadRef.current)) {
          return;
        }
        const payload = latestPayloadRef.current;
        fetch(`/api/reels/${reel.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            expectedVersion: versionRef.current,
            ...payload,
          }),
        }).catch(() => {});
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isTodoMode, reel.id]);

  useEffect(() => {
    const mountedAt = Date.now();
    return () => {
      if (Date.now() - mountedAt < 250) return;
      if (!isBlankManualMemo(isTodoMode, reelRef.current, latestPayloadRef.current)) {
        return;
      }
      dirtyRef.current = false;
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignore
      }
      fetch(`/api/reels/${initialReel.id}`, {
        method: "DELETE",
        keepalive: true,
      })
        .then(() => router.refresh())
        .catch(() => {});
    };
  }, [draftKey, initialReel.id, isTodoMode, router]);

  // 마운트 시 복구된 초안이 있으면 에디터 내용 동기화 / 비어 있는 할 일은 실제 체크박스 노드로 초기화
  useEffect(() => {
    if (!editor) return;
    const activeMd = initialDraft ? initialDraft.content_md : (initialReel.content_md ?? "");
    const isEffectivelyEmpty =
      activeMd.replace(/^[-*]\s*\[[ xX]\]\s*$/gm, "").trim() === "";

    if (isTodoMode && isEffectivelyEmpty) {
      editor.commands.setContent({
        type: "doc",
        content: [
          {
            type: "taskList",
            content: [
              {
                type: "taskItem",
                attrs: { checked: false },
                content: [{ type: "paragraph" }],
              },
            ],
          },
        ],
      });
      return;
    }

    if (initialDraft) {
      editor.commands.setContent(initialDraft.content_md);
    }
  }, [initialDraft, editor, isTodoMode, initialReel.content_md]);

  async function handleReloadLatest() {
    router.refresh();
    window.location.reload();
  }

  async function handleToggleFavorite() {
    const next = !reel.is_favorite;
    const res = await fetch(`/api/reels/${reel.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedVersion: versionRef.current,
        is_favorite: next,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      versionRef.current = data.reel.version;
      setReel(data.reel);
    }
  }

  async function handleTogglePin() {
    const next = !reel.is_pinned;
    const res = await fetch(`/api/reels/${reel.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedVersion: versionRef.current,
        is_pinned: next,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      versionRef.current = data.reel.version;
      setReel(data.reel);
    }
  }

  async function handleCopyForNotion() {
    const lines = [
      `# ${title || "제목 없는 메모"}`,
      oneLiner ? `\n> ${oneLiner}` : "",
      `\n${contentMd}`,
      reel.source_url ? `\n---\n출처: ${reel.source_url}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    await navigator.clipboard.writeText(lines);
    setCopiedNotion(true);
    setTimeout(() => setCopiedNotion(false), 2000);
  }

  async function handleReanalyze() {
    if (!reel.source_url || retrying) return;
    if (reel.is_user_edited) {
      const ok = window.confirm(
        "직접 편집한 메모입니다. 재분석 시 기존 본문은 유지되고 하단에 새 분석 결과가 추가됩니다. 계속할까요?"
      );
      if (!ok) return;
    }
    setRetrying(true);
    try {
      const res = await fetch(`/api/reels/${reel.id}/retry`, {
        method: "POST",
      });
      if (res.ok) {
        router.push("/");
        router.refresh();
      }
    } finally {
      setRetrying(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm("이 메모를 삭제할까요?")) return;
    const res = await fetch(`/api/reels/${reel.id}`, { method: "DELETE" });
    if (res.ok) {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignore
      }
      router.replace("/");
      router.refresh();
    }
  }

  async function handleSendToTodo() {
    if (!editor || sendingTodo) return;
    const { from, to, empty, $from } = editor.state.selection;
    const selected = empty
      ? $from.parent.textContent.trim()
      : editor.state.doc.textBetween(from, to, "\n").trim();

    if (!selected) {
      setTodoBanner("추가할 문장을 드래그하거나 줄 위에 커서를 두세요.");
      setTimeout(() => setTodoBanner(null), 2500);
      return;
    }

    setSendingTodo(true);
    try {
      const res = await fetch("/api/todo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: selected }),
      });
      if (res.ok) {
        setTodoBanner("내 할 일에 추가했습니다.");
        setTimeout(() => setTodoBanner(null), 4000);
      } else {
        setTodoBanner("추가에 실패했습니다.");
      }
    } finally {
      setSendingTodo(false);
    }
  }

  const saveLabel =
    saveState === "saving"
      ? "저장 중..."
      : saveState === "dirty"
        ? "편집 중"
        : saveState === "conflict"
          ? "충돌 발생"
          : saveState === "error"
            ? "저장 오류"
            : "저장됨";

  return (
    <div className="space-y-4">
      {/* 충돌 배너 (낙관적 락) */}
      {saveState === "conflict" && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>다른 기기에서 먼저 수정되었습니다.</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReloadLatest}
              className="px-2.5 py-1 text-xs font-medium rounded-lg bg-white border border-amber-300 hover:bg-amber-100 cursor-pointer"
            >
              최신본 불러오기
            </button>
            <button
              type="button"
              onClick={() => void persistChanges({ forceOverwrite: true })}
              className="px-2.5 py-1 text-xs font-medium rounded-lg bg-amber-900 text-white hover:bg-amber-800 cursor-pointer"
            >
              내 내용으로 덮어쓰기
            </button>
          </div>
        </div>
      )}

      {/* 상단 액션 바 (핵심 액션만 1줄 배치) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {!isTodoMode && (
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as Category);
                dirtyRef.current = true;
                setSaveState("dirty");
              }}
              className="px-2.5 py-1 text-xs font-medium rounded-lg bg-white border border-[#E6E2D8] text-[#1C1B18] focus:outline-none"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}
          <span className="text-[11px] font-mono text-[#6E6A61] truncate">
            {saveLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isTodoMode && (
            <button
              type="button"
              onClick={handleTogglePin}
              aria-label="상단 고정"
              title="상단 고정"
              className="p-1.5 rounded-lg bg-white border border-[#E6E2D8] hover:bg-[#EDEAE2] active:scale-[0.97] cursor-pointer"
            >
              <Pin
                className={`w-4 h-4 ${
                  reel.is_pinned
                    ? "fill-[#1F4E46] text-[#1F4E46]"
                    : "text-[#6E6A61]"
                }`}
              />
            </button>
          )}
          {!isTodoMode && (
            <button
              type="button"
              onClick={handleToggleFavorite}
              aria-label="즐겨찾기"
              title="즐겨찾기"
              className="p-1.5 rounded-lg bg-white border border-[#E6E2D8] hover:bg-[#EDEAE2] active:scale-[0.97] cursor-pointer"
            >
              <Star
                className={`w-4 h-4 ${
                  reel.is_favorite
                    ? "fill-[#1C1B18] text-[#1C1B18]"
                    : "text-[#6E6A61]"
                }`}
              />
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyForNotion}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#1F4E46] text-white hover:bg-[#183E37] active:scale-[0.97] whitespace-nowrap cursor-pointer"
          >
            {copiedNotion ? (
              <>
                <Check className="w-3.5 h-3.5" />
                복사됨
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                복사
              </>
            )}
          </button>
        </div>
      </div>

      {/* 메모 본문 카드 */}
      <div className="bg-white border border-[#E6E2D8] rounded-2xl p-5 sm:p-6 space-y-4">
        <textarea
          ref={titleRef}
          rows={1}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            dirtyRef.current = true;
            setSaveState("dirty");
          }}
          placeholder="메모 제목"
          className="w-full text-xl font-bold text-[#1C1B18] placeholder:text-[#A8A295] focus:outline-none resize-none overflow-hidden leading-snug"
        />

        {!isTodoMode && (
          <textarea
            ref={oneLinerRef}
            rows={1}
            value={oneLiner}
            onChange={(e) => {
              setOneLiner(e.target.value);
              dirtyRef.current = true;
              setSaveState("dirty");
            }}
            placeholder="한 줄 요약..."
            className="w-full text-base sm:text-sm text-[#57534A] placeholder:text-[#A8A295] focus:outline-none border-b border-[#F1EFEA] pb-2 resize-none overflow-hidden leading-relaxed"
          />
        )}

        {/* 에디터 상단 바: 릴스 메모는 직관적인 할 일 전송 바, 빈 메모/할 일은 서식 툴바 */}
        {editor && !isTodoMode && Boolean(reel.source_url) && (
          <div className="flex items-center justify-between gap-2 py-2 border-y border-[#F1EFEA]">
            <span className="text-xs text-[#6E6A61] truncate">
              {selectionMode === "range"
                ? "선택 문장 준비됨"
                : selectionMode === "cursor"
                  ? "현재 줄 선택됨"
                  : "문장 탭 또는 드래그"}
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleSendToTodo}
              disabled={sendingTodo || selectionMode === "none"}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                selectionMode === "range"
                  ? "bg-[#1F4E46] text-white"
                  : "bg-[#EEF4F2] text-[#1F4E46] border border-[#C9DDD8] hover:bg-[#DFECE8]"
              }`}
            >
              <ListPlus className="w-3.5 h-3.5" />
              {sendingTodo
                ? "추가 중"
                : selectionMode === "range"
                  ? "선택한 내용 할 일에 추가"
                  : "이 줄을 할 일에 추가"}
            </button>
          </div>
        )}

        {editor && (isTodoMode || !reel.source_url) && (
          <div className="flex items-center gap-0.5 py-1.5 border-y border-[#F1EFEA] overflow-x-auto no-scrollbar">
            <ToolbarBtn
              active={editor.isActive("heading", { level: 2 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              label="제목"
            >
              <Heading2 className="w-4 h-4" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive("bold")}
              onClick={() => editor.chain().focus().toggleBold().run()}
              label="굵게"
            >
              <Bold className="w-4 h-4" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive("bulletList")}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              label="글머리"
            >
              <List className="w-4 h-4" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive("orderedList")}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              label="번호 목록"
            >
              <ListOrdered className="w-4 h-4" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive("blockquote")}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              label="인용"
            >
              <Quote className="w-4 h-4" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive("taskList")}
              onClick={() => editor.chain().focus().toggleTaskList().run()}
              label="체크리스트"
            >
              <CheckSquare className="w-4 h-4" />
            </ToolbarBtn>
            <ToolbarBtn
              active={editor.isActive("codeBlock")}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              label="코드"
            >
              <Code className="w-4 h-4" />
            </ToolbarBtn>
            {!isTodoMode && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleSendToTodo}
                disabled={sendingTodo || selectionMode === "none"}
                className="ml-auto shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-[#EEF4F2] text-[#1F4E46] border border-[#C9DDD8] hover:bg-[#DFECE8] cursor-pointer disabled:opacity-40"
              >
                <ListPlus className="w-3.5 h-3.5" />
                {sendingTodo ? "추가 중" : "할 일 추가"}
              </button>
            )}
          </div>
        )}

        {todoBanner && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs rounded-lg bg-[#EEF4F2] border border-[#C9DDD8] text-[#1F4E46]">
            <span>{todoBanner}</span>
            <Link
              href="/todo"
              className="font-semibold underline underline-offset-2 shrink-0"
            >
              내 할 일 보기 →
            </Link>
          </div>
        )}

        <div className="relative">
          {isTodoMode &&
            !isEditorFocused &&
            contentMd.replace(/^[-*]\s*\[[ xX]\]\s*/gm, "").trim() === "" && (
              <span className="pointer-events-none absolute left-7 top-0 text-base leading-[1.7] text-[#A8A295]">
                할 일을 직접 입력해 보세요
              </span>
            )}
          <EditorContent editor={editor} />
        </div>

        {/* 태그 입력 (일반 메모에만 노출) */}
        {!isTodoMode && (
          <div className="pt-3 border-t border-[#F1EFEA] flex items-center gap-2">
            <span className="text-xs font-mono text-[#6E6A61] shrink-0">태그</span>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => {
                setTagsText(e.target.value);
                dirtyRef.current = true;
                setSaveState("dirty");
              }}
              placeholder="쉼표로 구분 (예: AI, 단축어, 생산성)"
              className="w-full text-xs font-mono text-[#3B3832] placeholder:text-[#A8A295] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* 보조 액션 (재분석 · 삭제) */}
      {(reel.source_url || !isTodoMode) && (
        <div className="flex items-center justify-end gap-2 px-1">
          {reel.source_url && (
            <button
              type="button"
              onClick={handleReanalyze}
              disabled={retrying}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white border border-[#E6E2D8] hover:bg-[#EDEAE2] text-[#57534A] cursor-pointer disabled:opacity-50"
            >
              <RotateCw className={`w-3.5 h-3.5 ${retrying ? "animate-spin" : ""}`} />
              {retrying ? "재분석 요청 중..." : "AI 재분석"}
            </button>
          )}
          {!isTodoMode && (
            <button
              type="button"
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white border border-[#E6E2D8] hover:bg-red-50 text-[#6E6A61] hover:text-red-700 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              삭제
            </button>
          )}
        </div>
      )}

      {/* 원본 참조 아코디언 (비어 있는 소스는 숨김) */}
      {(reel.transcript?.trim() || reel.original_caption?.trim() || reel.source_url) && (
        <div className="bg-white border border-[#E6E2D8] rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setTranscriptOpen((prev) => !prev)}
            className="w-full px-4 py-3 text-left text-xs font-medium text-[#57534A] flex items-center justify-between hover:bg-[#F8F7F4] cursor-pointer"
          >
            <span>원본 참고 자료 보기</span>
            <span className="font-mono text-[#6E6A61]">
              {transcriptOpen ? "접기 ▲" : "펼치기 ▼"}
            </span>
          </button>

          {transcriptOpen && (
            <div className="px-4 pb-4 pt-2 border-t border-[#F1EFEA] space-y-3">
              {reel.source_url && (
                <a
                  href={
                    (reel.canonical_url ?? reel.source_url).match(
                      /https?:\/\/(?:(?!https?:\/\/)[^\s<>"'])+/i
                    )?.[0] ?? reel.source_url
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-[#1F4E46] hover:underline font-medium"
                >
                  인스타/원본 영상 보기
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {reel.transcript?.trim() && (
                <div className="space-y-1">
                  <p className="text-[11px] font-mono text-[#6E6A61]">음성·자막</p>
                  <p className="text-xs text-[#57534A] whitespace-pre-wrap leading-relaxed bg-[#F8F7F4] p-3 rounded-lg border border-[#E6E2D8]">
                    {reel.transcript}
                  </p>
                </div>
              )}
              {reel.original_caption?.trim() && (
                <div className="space-y-1">
                  <p className="text-[11px] font-mono text-[#6E6A61]">원본 캡션</p>
                  <p className="text-xs text-[#57534A] whitespace-pre-wrap leading-relaxed bg-[#F8F7F4] p-3 rounded-lg border border-[#E6E2D8]">
                    {reel.original_caption}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ToolbarBtn({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`p-1.5 rounded-md transition-colors cursor-pointer ${
        active
          ? "bg-[#1C1B18] text-white"
          : "text-[#57534A] hover:bg-[#F1EFEA]"
      }`}
    >
      {children}
    </button>
  );
}
