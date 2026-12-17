export default function LoadingDeadlines() {
  return (
    <>
      <header className="page-top"><h1>Deadlines</h1></header>
      <div className="deadline-grid" role="status" aria-label="Loading deadlines">
        <div className="panel skeleton-panel"><i /><i /><i /></div>
        <div className="panel skeleton-panel"><i /><i /></div>
      </div>
    </>
  );
}
