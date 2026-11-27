"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Demo, deleteDemo, fetchDemos } from "@/lib/api";
import Sidebar from "@/components/dashboard/Sidebar";
import DemoCard from "@/components/dashboard/DemoCard";
import NewDemoModal from "@/components/modals/NewDemoModal";
import { IconDemo, IconPlus, IconSearch } from "@/components/icons";
import InstallExtensionButton from "@/components/InstallExtensionButton";

export default function HomePage() {
  const router = useRouter();
  const [demos, setDemos]         = useState<Demo[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState("");
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    fetchDemos()
      .then(setDemos)
      .catch(() => setError("Failed to load demos"))
      .finally(() => setLoading(false));
  }, []);

  async function handleDelete(id: string, title: string) {
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
    try {
      await deleteDemo(id);
      setDemos((prev) => prev.filter((d) => d.id !== id));
    } catch {
      alert("Failed to delete demo");
    }
  }

  function handleRenamed(updated: Demo) {
    setDemos((prev) => prev.map((d) => (d.id === updated.id ? { ...d, ...updated } : d)));
  }

  // Stats
  const totalSteps     = demos.reduce((sum, d) => sum + (d.steps?.length || 0), 0);
  const publishedCount = demos.filter((d) => d.status === "published").length;

  // Search
  const [search, setSearch] = useState("");
  const filteredDemos = search.trim()
    ? demos.filter((d) => d.title.toLowerCase().includes(search.toLowerCase()))
    : demos;

  return (
    <div className="flex h-screen bg-[#F0F0F5] overflow-hidden">

      {/* ── Sidebar ── */}
      <Sidebar />

      {/* ── Main content ── */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Top bar */}
        <header className="bg-white border-b border-gray-100 px-8 py-4 flex items-center justify-between flex-shrink-0 shadow-sm">
          {/* Search */}
          <div className="relative w-80">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
              <IconSearch />
            </span>
            <input
              type="text"
              placeholder="Search demos…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm bg-gray-50 border border-gray-200 rounded-full transition-all duration-150"
            />
          </div>

          {/* Install Extension Button - Top Right */}
          <InstallExtensionButton />
        </header>

        {/* Scrollable content */}
        <main className="flex-1 overflow-y-auto px-8 py-8">

          {/* Page heading */}
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-ink">My Demos</h1>
            <p className="text-sm text-gray-400 mt-1">All your interactive product demos in one place.</p>
          </div>

          {/* Stats bar */}
          <div className="grid grid-cols-3 gap-5 mb-8">
            {[
              { label: "Total Demos", value: demos.length,   accent: "border-brand" },
              { label: "Total Steps", value: totalSteps,     accent: "border-violet-400" },
              { label: "Published",   value: publishedCount, accent: "border-emerald-400" },
            ].map(({ label, value, accent }) => (
              <div key={label} className={`bg-white rounded-2xl border border-gray-100 border-l-4 ${accent} px-6 py-5 shadow-sm`}>
                <p className="text-3xl font-bold text-ink tracking-tight">{loading ? "—" : value}</p>
                <p className="text-xs text-gray-400 mt-1.5 font-semibold uppercase tracking-widest">{label}</p>
              </div>
            ))}
          </div>

          {error && <p className="text-red-500 text-sm mb-4">{error}</p>}

          {/* Content */}
          {loading ? (
            /* Skeleton grid */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white rounded-2xl border border-gray-100 overflow-hidden animate-pulse shadow-sm">
                  <div className="aspect-video bg-gray-100" />
                  <div className="p-5 space-y-2.5">
                    <div className="h-4 bg-gray-100 rounded-full w-3/4" />
                    <div className="h-3 bg-gray-100 rounded-full w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredDemos.length === 0 && search.trim() ? (
            /* No search results */
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <p className="text-gray-400 text-sm">No demos match &ldquo;{search}&rdquo;</p>
              <button onClick={() => setSearch("")} className="mt-2 text-brand text-sm hover:underline">Clear search</button>
            </div>
          ) : demos.length === 0 ? (
            /* Empty state */
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="w-20 h-20 rounded-2xl bg-brand/10 flex items-center justify-center mb-5">
                <IconDemo />
              </div>
              <h2 className="text-xl font-semibold text-ink mb-2">No demos yet</h2>
              <p className="text-gray-400 text-sm mb-6 max-w-xs">
                Create your first interactive product demo and share it with your team.
              </p>
              <button
                onClick={() => setShowModal(true)}
                className="flex items-center gap-1.5 px-6 py-2.5 bg-brand text-white text-sm font-semibold rounded-xl hover:bg-brand-dark transition-all duration-150 shadow-md shadow-brand/30"
              >
                <IconPlus /> Create your first demo
              </button>
            </div>
          ) : (
            /* Demo grid */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredDemos.map((demo) => (
                <DemoCard
                  key={demo.id}
                  demo={demo}
                  onDelete={handleDelete}
                  onRenamed={handleRenamed}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {/* New demo modal */}
      {showModal && (
        <NewDemoModal
          onClose={() => setShowModal(false)}
          onCreated={(id) => { setShowModal(false); router.push(`/edit/${id}`); }}
        />
      )}
    </div>
  );
}
