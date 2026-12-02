"use client";

import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Menu, Plus, Sparkles, Trash2 } from "lucide-react";
import { MAX_CATEGORIES } from "@/lib/types";

interface CategoryManagerModalProps {
  categories: string[];
  newCatName: string;
  catSaving: boolean;
  reclassifying: boolean;
  catNotice: string | null;
  catError: string | null;
  onChangeNewCatName: (v: string) => void;
  onAddCategory: (e: React.FormEvent) => void;
  onReorderCategories: (next: string[]) => void;
  onDeleteCategory: (name: string) => void;
  onReclassify: () => void;
  onClose: () => void;
}

export function CategoryManagerModal({
  categories,
  newCatName,
  catSaving,
  reclassifying,
  catNotice,
  catError,
  onChangeNewCatName,
  onAddCategory,
  onReorderCategories,
  onDeleteCategory,
  onReclassify,
  onClose,
}: CategoryManagerModalProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 60, tolerance: 6 },
    })
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = categories.indexOf(String(active.id));
    const newIdx = categories.indexOf(String(over.id));
    if (oldIdx === -1 || newIdx === -1) return;
    onReorderCategories(arrayMove(categories, oldIdx, newIdx));
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-[#F8F7F4] border-t sm:border border-[#E6E2D8] rounded-t-2xl sm:rounded-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#1C1B18]">
            카테고리 관리{" "}
            <span className="font-mono text-xs font-normal text-[#6E6A61]">
              ({categories.length}/{MAX_CATEGORIES})
            </span>
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onReclassify}
              disabled={catSaving || reclassifying}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-xl bg-[#EEF4F2] text-[#1F4E46] border border-[#C9DDD8] hover:bg-[#DFECE8] disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {reclassifying ? "분류 중..." : "AI 자동 재분류"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium rounded-xl bg-[#1F4E46] text-white cursor-pointer"
            >
              완료
            </button>
          </div>
        </div>

        {catNotice && (
          <p className="text-xs text-[#1F4E46] bg-[#EEF4F2] border border-[#C9DDD8] rounded-xl px-3 py-2">
            {catNotice}
          </p>
        )}

        <form onSubmit={onAddCategory} className="flex items-center gap-2">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => onChangeNewCatName(e.target.value)}
            maxLength={20}
            placeholder="새 카테고리 이름 입력..."
            className="flex-1 min-w-0 px-3 py-2 text-base sm:text-xs bg-white border border-[#E6E2D8] rounded-xl focus:outline-none focus:border-[#1F4E46]"
          />
          <button
            type="submit"
            disabled={
              catSaving ||
              !newCatName.trim() ||
              categories.length >= MAX_CATEGORIES
            }
            className="px-3.5 py-2 text-xs font-medium rounded-xl bg-[#1F4E46] text-white hover:bg-[#183E37] disabled:opacity-40 inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            추가
          </button>
        </form>

        {catError && (
          <p className="text-xs text-red-700 px-1">{catError}</p>
        )}

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={categories}
            strategy={verticalListSortingStrategy}
          >
            <div className="bg-white border border-[#E6E2D8] rounded-xl divide-y divide-[#F1EFEA] max-h-[50dvh] overflow-y-auto overflow-x-hidden">
              {categories.map((cat) => (
                <SortableCategoryRow
                  key={cat}
                  cat={cat}
                  disabled={catSaving}
                  onDelete={onDeleteCategory}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </div>
  );
}

function SortableCategoryRow({
  cat,
  disabled,
  onDelete,
}: {
  cat: string;
  disabled: boolean;
  onDelete: (name: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: cat });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(
      transform ? { ...transform, x: 0 } : null
    ),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center justify-between px-3.5 py-2.5 bg-white transition-shadow ${
        isDragging
          ? "relative z-20 shadow-md ring-1 ring-[#1F4E46]/25 rounded-xl opacity-95"
          : ""
      }`}
    >
      <span className="text-sm font-medium text-[#1C1B18] select-none">
        {cat}
      </span>

      <div className="flex items-center gap-1">
        {cat !== "기타" && (
          <button
            type="button"
            onClick={() => onDelete(cat)}
            disabled={disabled}
            aria-label={`${cat} 삭제`}
            className="p-2 rounded-lg text-[#6E6A61] hover:text-red-700 hover:bg-red-50 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          aria-label={`${cat} 순서 이동`}
          {...attributes}
          {...listeners}
          className="p-2 rounded-lg text-[#6E6A61] hover:text-[#1C1B18] touch-none cursor-grab active:cursor-grabbing"
        >
          <Menu className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
