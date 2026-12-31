// Public reporting contains sales units only. The validated raw/aggregate amount
// is retained in the private storage and is available to authorized upload history.
export function publicReports(state) {
  const { history, sales, ...published } = state;
  return {
    ...published,
    ...(sales ? { sales: {
      coverage: sales.coverage,
      updatedAt: sales.updatedAt,
      quantityOnly: true,
      rows: (sales.rows || []).map(({ amountMinor, ...row }) => row),
    } } : {}),
  };
}
