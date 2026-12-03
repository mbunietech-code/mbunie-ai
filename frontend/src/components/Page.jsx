/** Scrollable, centred page body used by the sidebar sections. */
export default function Page({ children }) {
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">{children}</div>
    </div>
  );
}
