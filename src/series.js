// All score inputs come from the match simulation. Damage credit is capped to
// keep a single high-HP opponent from deciding the entire leaderboard.
export function standings(units, previous = [], winner = null) {
  return units
    .map((a) => {
      const last = previous.find((p) => p.id === a.id && p.name === a.name);
      const score =
        100 * a.k +
        Math.min(300, Math.floor((a.dealt || 0) / 50)) +
        (a.crit || 0) * 5 +
        20 * (a.infections || 0) +
        (winner === a.team ? 60 : 0);
      return {
        id: a.id,
        name: a.name,
        points: (last?.points || 0) + score,
        k: a.k + (last?.k || 0),
        d: a.d + (last?.d || 0),
        damage: Math.floor(a.dealt || 0) + (last?.damage || 0),
        won: (last?.won || 0) + Number(winner === a.team),
      };
    })
    .sort(
      (a, b) => b.points - a.points || b.k - a.k || a.d - b.d || a.id - b.id,
    );
}
export function closeRound(match, series) {
  const table = standings(match.units, series.table, match.winner);
  return {
    number: series.number,
    total: series.total,
    table,
    results: [...series.results, match.winner],
    roundMvp: standings(match.units, [], match.winner)[0],
    carriers: match.initialCarriers || [],
  };
}
export function nextRound(series) {
  return { ...series, number: series.number + 1 };
}
export function selectCarriers(units, count, previous, random) {
  const fresh = units.filter((a) => !previous.includes(a.id));
  const pool = fresh.length >= count ? fresh : [...units];
  return Array.from(
    { length: count },
    () => pool.splice(Math.floor(random() * pool.length), 1)[0],
  );
}
