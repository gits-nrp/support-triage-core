export function rankEngineers(profiles, category, loads = {}) {
  const matches = Object.entries(profiles || {}).filter(([, profile]) => profile.active !== false && profile.available !== false)
    .map(([accountId, profile]) => {
      const skills = Array.isArray(profile.skills) ? profile.skills.map((skill) => String(skill).toUpperCase()) : [];
      const skillMatch = !skills.length || skills.includes(String(category || '').toUpperCase());
      const load = Math.max(0, Number(loads[accountId] || 0));
      return { accountId, displayName: profile.displayName || accountId, role: profile.role || 'engineer', onCall: profile.onCall === true, load, skillMatch, score: (skills.length ? 100 : 0) + (profile.onCall ? 25 : 0) - load * 5 };
    }).filter((engineer) => engineer.skillMatch).sort((a, b) => b.score - a.score || a.displayName.localeCompare(b.displayName));
  return matches;
}

export function summarizeDispatch(profiles, loads = {}) {
  return Object.entries(profiles || {}).filter(([, profile]) => profile.active !== false).map(([accountId, profile]) => ({
    accountId, displayName: profile.displayName || accountId, role: profile.role || 'engineer', available: profile.available !== false,
    onCall: profile.onCall === true, skills: Array.isArray(profile.skills) ? profile.skills : [], openTicketCount: Math.max(0, Number(loads[accountId] || 0)),
  })).sort((a, b) => Number(b.onCall) - Number(a.onCall) || a.openTicketCount - b.openTicketCount || a.displayName.localeCompare(b.displayName));
}
