/**
 * The Hub's groups part: chats for more than two people, always inside one university.
 *
 *   uni      Your university's community. Everyone whose university email is confirmed is in it.
 *   course   Your course and year at your university ("Psychology · Year 1"), from your profile.
 *   society  Made by a student; anyone at the same university can find it and join.
 *   study    A private study group: joined only with its invite code, at most STUDY_MAX people.
 *
 * There are no followers, likes or member counts anywhere: lists are alphabetical. Who is in a
 * society isn't shown (membership can say something personal, like faith or sexuality), only who
 * writes in it; a private study group shows its members to each other.
 *
 * Messages use the same store as direct messages (conversation `g:<group id>`). Blocking works
 * both ways in groups too: neither sees the other's messages.
 */
import { randomBytes } from 'node:crypto';
import { HttpError, clean, newId, now } from './util.js';
import { notAllowed, withoutSlurs } from './moderation.js';

// `groups` is a word SQLite keeps for itself, so the tables are grp and grp_member.
export const GROUPS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS grp (id TEXT PRIMARY KEY, kind TEXT NOT NULL, circle TEXT NOT NULL, key TEXT, name TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', owner TEXT, code TEXT, university TEXT NOT NULL DEFAULT '', created TEXT NOT NULL);
  CREATE UNIQUE INDEX IF NOT EXISTS grp_key ON grp (circle, key);
  CREATE UNIQUE INDEX IF NOT EXISTS grp_code ON grp (code);
  CREATE INDEX IF NOT EXISTS grp_circle ON grp (circle, kind);
  CREATE INDEX IF NOT EXISTS grp_owner ON grp (owner);
  CREATE TABLE IF NOT EXISTS grp_member (gid TEXT NOT NULL, uid TEXT NOT NULL, role TEXT NOT NULL, joined TEXT NOT NULL, read TEXT NOT NULL DEFAULT '', muted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (gid, uid)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS grp_member_uid ON grp_member (uid);
`;

export const STUDY_MAX = 30;
const OWN_MAX = 10; // societies and study groups one person can run
const NAME_MIN = 3;
const NAME_MAX = 50;
const ABOUT_MAX = 300;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const NOT_ALLOWED = 'That has a word that isn’t allowed on UniCircle. Keep it friendly.';
const APP_URL = 'https://unicircle-fpnq.onrender.com';
const KIND_WORDS = { uni: 'university community', course: 'course group', society: 'society', study: 'private study group' };

const isActive = (m) => !!m && (m.role === 'owner' || m.role === 'member');
const cid = (gid) => `g:${gid}`;
const simple = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Degree words left out, so "BSc Psychology (Hons)" and "Psychology" are one course group.
const DEGREE = /\b(bsc|ba|bs|msc|ma|meng|beng|mphys|mchem|mmath|msci|mpharm|llb|llm|mbchb|mbbs|bds|bvsc|bmus|bed|med|mres|mphil|phd|dphil|pgce|pgdip|pgcert|fdsc|fda|hnd|hnc|hons|honours|degree|joint|single)\b/gi;

/** The course part of a course group's key, or '' when there isn't a real course. */
export function courseKey(course) {
  const k = simple(String(course || '').replace(/\([^)]*\)/g, ' ').replace(DEGREE, ' '));
  return k === 'my course' || k.length < 2 ? '' : k;
}

/** "BSc computer science (Hons)" -> "Computer Science". */
function courseName(course) {
  const s = clean(String(course || '').replace(/\([^)]*\)/g, ' ').replace(DEGREE, ' '), 60)
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.\-–&]+|[\s,.\-–&]+$/g, '');
  if (s !== s.toLowerCase()) return s;
  const small = new Set(['and', 'with', 'of', 'in', 'for', 'the', 'to', 'a']);
  return s
    .split(' ')
    .map((w, i) => (i && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

export const groupMethods = {
  // -------------------------------------------------------------------------------------------
  // Reading

  group(gid) {
    if (typeof gid !== 'string' || !gid) return null;
    return this.sql.exec('SELECT * FROM grp WHERE id = ?', gid).toArray()[0] || null;
  },

  memberOf(gid, uid) {
    return this.sql.exec('SELECT * FROM grp_member WHERE gid = ? AND uid = ?', gid, uid).toArray()[0] || null;
  },

  /** Whether someone may read a group: a member at its university, or the admin. */
  canViewGroup(u, g, m = this.memberOf(g.id, u.id)) {
    if (!u || u.suspended) return false;
    if (this.isAdmin(u)) return true;
    return isActive(m) && this.circleOf(u) === g.circle;
  },

  /** A group someone may read, or a 404 (a group you can't see doesn't exist, as far as you know). */
  viewable(u, gid) {
    const g = this.group(gid);
    const m = g && this.memberOf(g.id, u.id);
    if (!g || !this.canViewGroup(u, g, m)) throw new HttpError(404, 'This group isn’t available.', 'gone');
    return { g, m };
  },

  /** Either has blocked the other, so neither sees the other's messages. */
  hiddenFrom(viewer, fromId) {
    if (!fromId || fromId === viewer.id) return false;
    if (viewer.blocked.has(fromId)) return true;
    const o = this.user(fromId);
    return !!o && o.blocked.has(viewer.id);
  },

  visibleMessages(u, gid) {
    return this.conv(cid(gid)).msgs.filter((x) => !this.hiddenFrom(u, x.from));
  },

  /**
   * Puts a student in their university's community and their course group, and takes them out of
   * ones that no longer fit (a new course, or a new university). Ones they left stay left.
   */
  ensureAutoGroups(u) {
    const circle = this.circleOf(u);
    const want = [];
    if (circle) {
      const uni = u.verified?.university || u.university || 'Your university';
      want.push({ kind: 'uni', key: 'uni', name: uni });
      const ck = courseKey(u.course);
      const year = clean(u.year, 30);
      if (ck && year) want.push({ kind: 'course', key: `course:${ck}|${simple(year)}`, name: `${courseName(u.course)} · ${year}` });
      for (const w of want) {
        let g = this.sql.exec('SELECT * FROM grp WHERE circle = ? AND key = ?', circle, w.key).toArray()[0];
        if (!g) {
          const id = newId('g');
          this.sql.exec('INSERT INTO grp (id, kind, circle, key, name, about, university, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, w.kind, circle, w.key, w.name, '', uni, now());
          g = this.group(id);
        }
        w.id = g.id;
        // New members start with nothing unread, and big groups stay quiet until they choose otherwise.
        if (!this.memberOf(g.id, u.id)) this.sql.exec('INSERT INTO grp_member (gid, uid, role, joined, read, muted) VALUES (?, ?, ?, ?, ?, 1)', g.id, u.id, 'member', now(), now());
      }
    }
    const keep = new Set(want.map((w) => w.id));
    const mine = this.sql.exec("SELECT m.gid, m.role FROM grp_member m JOIN grp g ON g.id = m.gid WHERE m.uid = ? AND g.kind IN ('uni', 'course')", u.id).toArray();
    for (const r of mine) if (!keep.has(r.gid) && r.role !== 'removed') this.sql.exec('DELETE FROM grp_member WHERE gid = ? AND uid = ?', r.gid, u.id);
  },

  groupSummary(u, g, m) {
    const msgs = this.visibleMessages(u, g.id);
    const last = msgs.at(-1);
    const read = m?.read || '';
    const owner = g.owner ? this.user(g.owner) : null;
    return {
      id: g.id,
      kind: g.kind,
      name: g.name,
      about: g.about,
      university: g.university,
      role: m && isActive(m) ? m.role : 'viewer',
      muted: !!m?.muted,
      unread: m && isActive(m) ? msgs.filter((x) => x.from !== u.id && x.at > read).length : 0,
      last: last ? { from: last.from, name: last.from === u.id ? 'You' : this.user(last.from)?.name || 'Deleted account', text: last.text.slice(0, 160), at: last.at } : null,
      owner: owner ? { id: owner.id, name: owner.name } : null,
      ...(g.kind === 'study' && isActive(m) ? { code: g.code } : {}),
      created: g.created,
    };
  },

  /** The groups someone is in, most recent conversation first. */
  groupsFor(u) {
    if (u.suspended) return [];
    this.ensureAutoGroups(u);
    const rows = this.sql.exec("SELECT g.*, m.role AS mrole, m.read AS mread, m.muted AS mmuted, m.joined AS mjoined FROM grp_member m JOIN grp g ON g.id = m.gid WHERE m.uid = ? AND m.role IN ('owner', 'member')", u.id).toArray();
    const out = [];
    for (const r of rows) {
      const m = { gid: r.id, uid: u.id, role: r.mrole, read: r.mread, muted: r.mmuted, joined: r.mjoined };
      if (!this.canViewGroup(u, r, m)) continue;
      out.push(this.groupSummary(u, r, m));
    }
    const order = { uni: 0, course: 1 };
    return out.sort((a, b) => (b.last?.at || b.created).localeCompare(a.last?.at || a.created) || (order[a.kind] ?? 2) - (order[b.kind] ?? 2));
  },

  /** Societies at your university you could join, and the community or course group if you left them. A–Z, no counts. */
  discoverFor(u) {
    if (u.suspended) return [];
    const admin = this.isAdmin(u);
    const circle = this.circleOf(u);
    if (!circle && !admin) return [];
    const rows = admin
      ? this.sql.exec("SELECT * FROM grp WHERE kind IN ('society', 'uni') ORDER BY name COLLATE NOCASE LIMIT 500").toArray()
      : this.sql.exec("SELECT * FROM grp WHERE circle = ? AND kind IN ('society', 'uni', 'course') ORDER BY name COLLATE NOCASE LIMIT 500", circle).toArray();
    const out = [];
    for (const g of rows) {
      const m = this.memberOf(g.id, u.id);
      if (isActive(m) || m?.role === 'removed') continue;
      // A course group shows only to people on that course who left it.
      if (g.kind === 'course' && m?.role !== 'left') continue;
      if (g.kind === 'uni' && !admin && m?.role !== 'left') continue;
      const owner = g.owner ? this.user(g.owner) : null;
      out.push({ id: g.id, kind: g.kind, name: g.name, about: g.about, university: g.university, owner: owner ? { id: owner.id, name: owner.name } : null });
    }
    return out;
  },

  groupsView(u) {
    return { groups: this.groupsFor(u), discover: this.discoverFor(u) };
  },

  /** Sends people their list of groups again (the list to discover is fetched when it's opened). */
  pushGroups(...uids) {
    for (const id of new Set(uids)) {
      const u = this.sockets.has(id) && this.user(id);
      if (u) this.push(id, { type: 'groups', groups: this.groupsFor(u) });
    }
  },

  activeMemberIds(gid) {
    return this.sql
      .exec("SELECT uid FROM grp_member WHERE gid = ? AND role IN ('owner', 'member')", gid)
      .toArray()
      .map((r) => r.uid);
  },

  /** Tells every connected member who may see it (blocks both ways are respected). */
  pushToGroup(g, event, fromId) {
    for (const uid of this.sockets.keys()) {
      const m = this.memberOf(g.id, uid);
      if (!isActive(m)) continue;
      const viewer = this.user(uid);
      if (!viewer || !this.canViewGroup(viewer, g, m) || (fromId && this.hiddenFrom(viewer, fromId))) continue;
      const from = fromId && fromId !== uid ? this.user(fromId) : null;
      this.push(uid, { ...event, muted: !!m.muted, ...(from ? { from: this.pub(from, viewer) } : {}) });
    }
  },

  /** A group with its recent messages, the people who wrote them, and (study groups) its members. Marks it read. */
  groupDetail(u, gid) {
    const { g, m } = this.viewable(u, gid);
    const msgs = this.visibleMessages(u, g.id);
    const ids = new Set(msgs.map((x) => x.from));
    let members;
    if (g.kind === 'study') {
      members = this.activeMemberIds(g.id)
        .map((id) => this.user(id))
        .filter((x) => x && !this.hiddenFrom(u, x.id))
        .map((x) => ({ ...this.pub(x, u), owner: x.id === g.owner }))
        .sort((a, b) => Number(b.owner) - Number(a.owner) || a.name.localeCompare(b.name));
    }
    ids.delete(u.id);
    const people = [...ids].map((id) => this.user(id)).filter(Boolean).map((x) => this.pub(x, u));
    if (isActive(m) && msgs.length) this.sql.exec('UPDATE grp_member SET read = ? WHERE gid = ? AND uid = ?', now(), g.id, u.id);
    const summary = this.groupSummary(u, g, isActive(m) ? { ...m, read: now() } : m);
    return { group: summary, messages: msgs, people, ...(members ? { members } : {}), admin: this.isAdmin(u) };
  },

  // -------------------------------------------------------------------------------------------
  // Making and joining

  groupFields(body, partial = false) {
    const out = {};
    if (!partial || body.name !== undefined) {
      const name = clean(String(body.name ?? '').replace(/\s+/g, ' '), NAME_MAX);
      if (name.length < NAME_MIN) throw new HttpError(400, `Give it a name of at least ${NAME_MIN} letters.`);
      out.name = name;
    }
    if (!partial || body.about !== undefined) out.about = clean(String(body.about ?? '').replace(/\n{3,}/g, '\n\n'), ABOUT_MAX);
    if (notAllowed(out.name) || notAllowed(out.about)) throw new HttpError(400, NOT_ALLOWED);
    return out;
  },

  newCode() {
    const top = 256 - (256 % CODE_CHARS.length); // no letter more likely than another
    for (;;) {
      let code = '';
      while (code.length < 8) for (const b of randomBytes(16)) if (b < top && code.length < 8) code += CODE_CHARS[b % CODE_CHARS.length];
      if (!this.sql.exec('SELECT 1 FROM grp WHERE code = ?', code).toArray().length) return code;
    }
  },

  mayRunGroups(u) {
    if (u.suspended) throw new HttpError(403, 'Your account is suspended.', 'suspended');
    if (!this.circleOf(u)) throw new HttpError(403, 'Confirm your university email first.', 'verify');
  },

  createGroup(u, body) {
    this.mayRunGroups(u);
    const kind = body.kind === 'society' ? 'society' : body.kind === 'study' ? 'study' : '';
    if (!kind) throw new HttpError(400, 'Choose a study group or a society.');
    const { name, about } = this.groupFields(body);
    const owned = this.sql.exec('SELECT COUNT(*) AS n FROM grp WHERE owner = ?', u.id).toArray()[0].n;
    if (owned >= OWN_MAX) throw new HttpError(400, `You can run up to ${OWN_MAX} groups. Delete one you don’t use first.`);
    const circle = this.circleOf(u);
    const key = kind === 'society' ? `society:${simple(name)}` : null;
    if (key && this.sql.exec('SELECT 1 FROM grp WHERE circle = ? AND key = ?', circle, key).toArray().length)
      throw new HttpError(409, 'There’s already a society with that name at your university. Find it in Groups and join it.');
    if (!this.allow(`gnew:${u.id}`, kind === 'society' ? 3 : 5, 86_400_000, true)) throw new HttpError(429, 'You’ve made a lot of groups today. Try again tomorrow.');
    const id = newId('g');
    const code = kind === 'study' ? this.newCode() : null;
    const university = u.verified?.university || u.university;
    this.sql.exec('INSERT INTO grp (id, kind, circle, key, name, about, owner, code, university, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', id, kind, circle, key, name, about, u.id, code, university, now());
    this.sql.exec('INSERT OR REPLACE INTO grp_member (gid, uid, role, joined, read, muted) VALUES (?, ?, ?, ?, ?, 0)', id, u.id, 'owner', now(), now());
    this.pushGroups(u.id);
    return { group: this.groupSummary(u, this.group(id), this.memberOf(id, u.id)), ...this.groupsView(u) };
  },

  /** Join a society, or come back to your university community or course group. */
  joinGroup(u, gid) {
    if (u.suspended) throw new HttpError(403, 'Your account is suspended.', 'suspended');
    const g = this.group(gid);
    const admin = this.isAdmin(u);
    const circle = this.circleOf(u);
    if (!g || (!admin && g.circle !== circle)) throw new HttpError(404, 'This group isn’t available.', 'gone');
    const m = this.memberOf(g.id, u.id);
    if (isActive(m)) return { group: this.groupSummary(u, g, m), ...this.groupsView(u) };
    if (m?.role === 'removed') throw new HttpError(403, 'You were removed from this group, so you can’t join it again.', 'removed');
    if (g.kind === 'study') throw new HttpError(403, 'Private study groups are joined with their invite code.');
    if (g.kind === 'course' && m?.role !== 'left' && !admin) throw new HttpError(403, 'Course groups are for students on that course.');
    if (!this.allow(`gjoin:${u.id}`, 60, 3_600_000, true)) throw new HttpError(429, 'Too many tries. Try again later.');
    this.sql.exec('INSERT OR REPLACE INTO grp_member (gid, uid, role, joined, read, muted) VALUES (?, ?, ?, ?, ?, ?)', g.id, u.id, 'member', now(), now(), g.kind === 'society' ? 0 : 1);
    this.pushGroups(u.id);
    return { group: this.groupSummary(u, g, this.memberOf(g.id, u.id)), ...this.groupsView(u) };
  },

  /** Join a private study group with the code a member shared. */
  joinByCode(u, body) {
    this.mayRunGroups(u);
    // Few tries an hour, so codes can't be guessed.
    if (!this.allow(`gcode:${u.id}`, 10, 3_600_000, true)) throw new HttpError(429, 'Too many codes tried. Try again in an hour.');
    const code = String(body.code || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const g = code.length === 8 ? this.sql.exec("SELECT * FROM grp WHERE code = ? AND kind = 'study'", code).toArray()[0] : null;
    if (!g || (g.circle !== this.circleOf(u) && !this.isAdmin(u))) throw new HttpError(404, 'That code doesn’t match a study group at your university. Check it with whoever sent it.');
    const m = this.memberOf(g.id, u.id);
    if (isActive(m)) return { group: this.groupSummary(u, g, m), ...this.groupsView(u) };
    if (m?.role === 'removed') throw new HttpError(403, 'You were removed from this group, so you can’t join it again.', 'removed');
    if (this.activeMemberIds(g.id).length >= STUDY_MAX) throw new HttpError(400, `This study group is full (${STUDY_MAX} people).`);
    this.sql.exec('INSERT OR REPLACE INTO grp_member (gid, uid, role, joined, read, muted) VALUES (?, ?, ?, ?, ?, 0)', g.id, u.id, 'member', now(), now());
    this.pushGroups(u.id);
    this.pushToGroup(g, { type: 'group-members', gid: g.id });
    return { group: this.groupSummary(u, g, this.memberOf(g.id, u.id)), ...this.groupsView(u) };
  },

  /** The person who has been in the group longest takes it over; an empty group is deleted. */
  handOver(g, leaving) {
    const next = this.sql.exec("SELECT uid FROM grp_member WHERE gid = ? AND uid != ? AND role = 'member' ORDER BY joined LIMIT 1", g.id, leaving).toArray()[0]?.uid;
    if (!next) {
      this.dropGroup(g);
      return null;
    }
    this.sql.exec('UPDATE grp SET owner = ? WHERE id = ?', next, g.id);
    this.sql.exec("UPDATE grp_member SET role = 'owner' WHERE gid = ? AND uid = ?", g.id, next);
    return next;
  },

  leaveGroup(u, gid) {
    const g = this.group(gid);
    const m = g && this.memberOf(g.id, u.id);
    if (!g || !isActive(m)) return this.groupsView(u);
    const members = this.activeMemberIds(g.id).filter((id) => id !== u.id);
    // Left auto groups stay left (they can join again from Groups); others just end.
    if (g.kind === 'uni' || g.kind === 'course') this.sql.exec("UPDATE grp_member SET role = 'left' WHERE gid = ? AND uid = ?", g.id, u.id);
    else this.sql.exec('DELETE FROM grp_member WHERE gid = ? AND uid = ?', g.id, u.id);
    if (m.role === 'owner') {
      const next = this.handOver(g, u.id);
      this.pushGroups(...members);
      if (next) this.pushToGroup(g, { type: 'group-members', gid: g.id });
    } else if (g.kind === 'study') this.pushToGroup(g, { type: 'group-members', gid: g.id });
    this.pushGroups(u.id);
    return this.groupsView(u);
  },

  setMuted(u, gid, muted) {
    const { g, m } = this.viewable(u, gid);
    if (!isActive(m)) throw new HttpError(403, 'Join this group first.');
    this.sql.exec('UPDATE grp_member SET muted = ? WHERE gid = ? AND uid = ?', muted ? 1 : 0, g.id, u.id);
    this.pushGroups(u.id);
    return { muted: !!muted };
  },

  markGroupRead(u, gid) {
    const g = this.group(gid);
    const m = g && this.memberOf(g.id, u.id);
    if (!isActive(m)) return { ok: true };
    this.sql.exec('UPDATE grp_member SET read = ? WHERE gid = ? AND uid = ?', now(), g.id, u.id);
    return { ok: true };
  },

  // -------------------------------------------------------------------------------------------
  // Running a group (its owner, or the admin)

  ownerOrAdmin(u, gid) {
    const { g, m } = this.viewable(u, gid);
    const admin = this.isAdmin(u);
    if (!admin && !(m?.role === 'owner' && g.owner === u.id)) throw new HttpError(403, 'Only the person who runs this group can do that.');
    return { g, m, admin };
  },

  editGroup(u, gid, body) {
    const { g } = this.ownerOrAdmin(u, gid);
    if (g.kind !== 'society' && g.kind !== 'study') throw new HttpError(400, 'This group’s name comes from the university and course.');
    const f = this.groupFields(body, true);
    const name = f.name ?? g.name;
    const about = f.about ?? g.about;
    const key = g.kind === 'society' ? `society:${simple(name)}` : null;
    if (key && key !== g.key && this.sql.exec('SELECT 1 FROM grp WHERE circle = ? AND key = ?', g.circle, key).toArray().length)
      throw new HttpError(409, 'There’s already a society with that name at your university.');
    this.sql.exec('UPDATE grp SET name = ?, about = ?, key = ? WHERE id = ?', name, about, key, g.id);
    this.pushGroups(...this.activeMemberIds(g.id));
    return this.groupDetail(u, g.id);
  },

  newGroupCode(u, gid) {
    const { g } = this.ownerOrAdmin(u, gid);
    if (g.kind !== 'study') throw new HttpError(400, 'Only private study groups have codes.');
    const code = this.newCode();
    this.sql.exec('UPDATE grp SET code = ? WHERE id = ?', code, g.id);
    this.pushGroups(...this.activeMemberIds(g.id));
    return { code };
  },

  /** Remove someone: they can't come back. Their earlier messages stay unless deleted one by one. */
  removeFromGroup(u, gid, body) {
    const { g } = this.ownerOrAdmin(u, gid);
    const id = String(body.id || '');
    if (id === u.id) throw new HttpError(400, 'Leave the group instead.');
    const m = this.memberOf(g.id, id);
    if (m?.role === 'owner' && !this.isAdmin(u)) throw new HttpError(403, 'You can’t remove the person who runs the group.');
    if (m?.role === 'owner') this.handOver(g, id);
    if (!this.group(g.id)) return { ok: true };
    this.sql.exec('INSERT OR REPLACE INTO grp_member (gid, uid, role, joined, read, muted) VALUES (?, ?, ?, ?, ?, 1)', g.id, id, 'removed', m?.joined || now(), m?.read || '');
    this.push(id, { type: 'group-gone', gid: g.id, reason: 'removed' });
    this.pushGroups(id);
    if (g.kind === 'study') this.pushToGroup(g, { type: 'group-members', gid: g.id });
    return { ok: true };
  },

  /** Delete a group and everything in it. */
  dropGroup(g) {
    const members = this.activeMemberIds(g.id);
    this.sql.exec('DELETE FROM grp_member WHERE gid = ?', g.id);
    this.sql.exec('DELETE FROM grp WHERE id = ?', g.id);
    this.sql.exec('DELETE FROM messages WHERE conv = ?', cid(g.id));
    this.convs.delete(cid(g.id));
    for (const id of members) this.push(id, { type: 'group-gone', gid: g.id, reason: 'deleted' });
    this.pushGroups(...members);
  },

  deleteGroup(u, gid) {
    const { g } = this.ownerOrAdmin(u, gid);
    if (g.kind !== 'society' && g.kind !== 'study') throw new HttpError(400, 'University and course groups can’t be deleted.');
    this.dropGroup(g);
    return this.groupsView(u);
  },

  // -------------------------------------------------------------------------------------------
  // Messages

  sendToGroup(u, gid, body) {
    if (u.suspended) throw new HttpError(403, 'Your account is suspended.', 'suspended');
    const { g, m } = this.viewable(u, gid);
    if (!isActive(m)) throw new HttpError(403, 'Join this group to write in it.', 'not-member');
    const clientId = clean(body.clientId, 64);
    const text = withoutSlurs(clean(typeof body.text === 'string' ? body.text.replace(/\n{3,}/g, '\n\n') : '', 2000));
    if (!text) throw new HttpError(400, 'Write something first.', 'empty');
    const c = this.conv(cid(g.id));
    const dup = clientId && c.msgs.slice(-50).find((x) => x.from === u.id && x.clientId === clientId);
    if (dup) return { message: dup };
    if (!this.allow(`gmsg:${u.id}`, 20, 60_000)) throw new HttpError(429, 'You’re sending messages very quickly. Wait a moment.', 'slow-down');
    const msg = { id: newId('m'), from: u.id, text, at: now(), clientId };
    this.saveMessage(cid(g.id), c, msg);
    this.sql.exec('UPDATE grp_member SET read = ? WHERE gid = ? AND uid = ?', msg.at, g.id, u.id);
    this.pushToGroup(g, { type: 'group-message', gid: g.id, message: msg }, u.id);
    this.notifyGroup(g, u, text);
    return { message: msg };
  },

  /** Find a stored group message by id: [row number, message]. */
  findGroupMessage(gid, mid) {
    for (const r of this.sql.exec('SELECT n, data FROM messages WHERE conv = ? AND instr(data, ?) > 0', cid(gid), `"id":"${mid}"`).toArray()) {
      const x = JSON.parse(r.data);
      if (x.id === mid) return [r.n, x];
    }
    return [null, null];
  },

  /** Your own message, or (for whoever runs the group, and the admin) anyone's. */
  deleteGroupMessage(u, gid, mid) {
    const { g, m } = this.viewable(u, gid);
    const [n, x] = this.findGroupMessage(g.id, String(mid || ''));
    if (!x) throw new HttpError(404, 'That message has already gone.');
    const runs = m?.role === 'owner' && g.owner === u.id;
    if (x.from !== u.id && !runs && !this.isAdmin(u)) throw new HttpError(403, 'You can only delete your own messages.');
    this.sql.exec('DELETE FROM messages WHERE conv = ? AND n = ?', cid(g.id), n);
    const c = this.convs.get(cid(g.id));
    if (c) c.msgs = c.msgs.filter((y) => y.id !== x.id);
    this.pushToGroup(g, { type: 'group-unsend', gid: g.id, id: x.id });
    return { ok: true };
  },

  /** Report a message (about who wrote it) or a society or study group itself (about who runs it). */
  async reportInGroup(u, gid, body) {
    const { g } = this.viewable(u, gid);
    const mid = String(body.message || '');
    let about;
    let said = [];
    if (mid) {
      const x = this.conv(cid(g.id)).msgs.find((y) => y.id === mid) || this.findGroupMessage(g.id, mid)[1];
      if (!x) throw new HttpError(404, 'That message has gone.');
      about = x.from;
      const theirs = this.conv(cid(g.id)).msgs.filter((y) => y.from === about);
      said = [x, ...theirs.filter((y) => y.id !== x.id).slice(-9)].map((y) => ({ at: y.at, text: y.text }));
    } else {
      if (!g.owner) throw new HttpError(400, 'Report a message in this group instead.');
      about = g.owner;
    }
    const context = [
      `In the ${KIND_WORDS[g.kind]} “${g.name}” at ${g.university || 'their university'}.`,
      mid ? '' : `What the group says about itself: ${g.about || '(nothing)'}`,
      `To delete ${mid ? 'the message' : 'the group'}, open ${APP_URL}/group/${g.id} while signed in as the admin.`,
    ]
      .filter(Boolean)
      .join('\n');
    return this.report(u, { id: about, reason: body.reason, note: body.note, block: !!body.block }, { said, context, inGroup: true });
  },

  // -------------------------------------------------------------------------------------------
  // Your data

  /** Every group message you wrote: [conversation, row number, message]. */
  myGroupMessages(uid) {
    return this.sql
      .exec("SELECT conv, n, data FROM messages WHERE conv LIKE 'g:%' AND instr(data, ?) > 0", `"from":"${uid}"`)
      .toArray()
      .map((r) => [r.conv, r.n, JSON.parse(r.data)])
      .filter(([, , x]) => x.from === uid);
  },

  groupsExport(u) {
    const groups = this.sql
      .exec('SELECT g.name, g.kind, g.university, m.role, m.joined FROM grp_member m JOIN grp g ON g.id = m.gid WHERE m.uid = ?', u.id)
      .toArray()
      .map((r) => ({ name: r.name, kind: KIND_WORDS[r.kind] || r.kind, university: r.university, role: r.role, joined: r.joined }));
    const names = new Map();
    const messages = this.myGroupMessages(u.id).map(([conv, , x]) => {
      if (!names.has(conv)) names.set(conv, this.group(conv.slice(2))?.name || 'A deleted group');
      return { group: names.get(conv), at: x.at, text: x.text };
    });
    return { groups, groupMessages: messages.sort((a, b) => a.at.localeCompare(b.at)) };
  },

  /** On deleting an account: its group messages go, and groups it ran pass on (or end if empty). */
  groupsDelete(u) {
    const convs = new Set();
    for (const [conv, n] of this.myGroupMessages(u.id)) {
      this.sql.exec('DELETE FROM messages WHERE conv = ? AND n = ?', conv, n);
      convs.add(conv);
    }
    for (const c of convs) this.convs.delete(c);
    for (const g of this.sql.exec('SELECT * FROM grp WHERE owner = ?', u.id).toArray()) {
      const others = this.activeMemberIds(g.id).filter((id) => id !== u.id);
      this.sql.exec('DELETE FROM grp_member WHERE gid = ? AND uid = ?', g.id, u.id);
      this.handOver(g, u.id);
      this.pushGroups(...others);
    }
    this.sql.exec('DELETE FROM grp_member WHERE uid = ?', u.id);
  },
};
