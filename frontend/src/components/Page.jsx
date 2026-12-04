/** Scrollable, centred page body used by the sidebar sections. */
export default function Page({ children, wide = "max-w-2xl" }) {
  return (
    <div className="flex-1 overflow-y-auto">
      <div className={`mx-auto space-y-4 p-4 sm:p-6 ${wide}`}>{children}</div>
    </div>
  );
}
