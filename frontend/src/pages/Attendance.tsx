import { useState, useEffect, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import {
  fetchAttendance,
  fetchKnownAttendees,
  addAttendance,
  checkScheduleAssignments,
  updateAttendance,
  deleteAttendance,
  type KnownAttendee,
  type ScheduleAssignmentNotice,
} from '../api/attendance';
import { AttendanceRecord } from '../types';
import ConfirmModal from '../components/ConfirmModal';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatTimePH, getTodayDate } from '../utils/csv';
import { ATTENDANCE_GROUPS, getAttendanceGroupCounts } from '../utils/attendanceGroups';

type ScheduleNoticeState = {
  name: string;
  date: string;
  assignments: ScheduleAssignmentNotice[];
};

export default function Attendance() {
  const today = getTodayDate();

  const [date, setDate] = useState(today);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');

  const [fullName, setFullName] = useState('');
  const [contact, setContact] = useState('');
  const [ministry, setMinistry] = useState('');
  const [notes, setNotes] = useState('');

  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editContact, setEditContact] = useState('');
  const [editMinistry, setEditMinistry] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);
  const [editConfirm, setEditConfirm] = useState(false);

  const [scheduleNotice, setScheduleNotice] = useState<ScheduleNoticeState | null>(null);
  const [knownAttendees, setKnownAttendees] = useState<KnownAttendee[]>([]);
  const [nameFocused, setNameFocused] = useState(false);

  useEffect(() => {
    loadRecords();
  }, [date]);

  useEffect(() => {
    loadKnownAttendees();
  }, []);

  async function loadRecords() {
    setLoading(true);

    try {
      const data = await fetchAttendance(date);
      setRecords(data);
    } catch {
      toast.error('Failed to load attendance');
    } finally {
      setLoading(false);
    }
  }

  async function loadKnownAttendees() {
    try {
      const data = await fetchKnownAttendees();
      setKnownAttendees(data);
    } catch {
      /*
        Do not block the attendance page if previous attendee suggestions fail.
      */
    }
  }

  function normalizeText(value: string) {
    return value.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function applyKnownAttendee(attendee: KnownAttendee) {
    setFullName(attendee.full_name);

    if (attendee.contact_number) {
      setContact(attendee.contact_number);
    }

    if (attendee.ministry_group) {
      setMinistry(attendee.ministry_group);
    }

    setNameFocused(false);
  }

  function handleFullNameChange(value: string) {
    setFullName(value);
    setNameFocused(true);

    const match = knownAttendees.find(
      attendee => normalizeText(attendee.full_name) === normalizeText(value)
    );

    if (!match) return;

    if (match.contact_number) {
      setContact(match.contact_number);
    }

    if (match.ministry_group) {
      setMinistry(match.ministry_group);
    }
  }

  async function showScheduleNoticeForRegistrant(record: AttendanceRecord) {
    try {
      const assignments = await checkScheduleAssignments(record.full_name, date);

      if (assignments.length === 0) {
        setScheduleNotice(null);
        return;
      }

      setScheduleNotice({
        name: record.full_name,
        date,
        assignments,
      });

      const positions = assignments.map(item => item.position).join(', ');

      toast.success(
        `Reminder: ${record.full_name}, you are scheduled for ${positions}.`,
        {
          duration: 9000,
        }
      );
    } catch {
      /*
        Do not block attendance registration if schedule checking fails.
        Attendance was already saved successfully.
      */
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!fullName.trim()) return toast.error('Full name is required');
    if (!ministry) return toast.error('Age/Gender group is required');

    setSubmitting(true);

    try {
      const record = await addAttendance({
        full_name: fullName,
        attendance_date: date,
        contact_number: contact,
        ministry_group: ministry,
        notes,
      });

      setRecords(prev => [...prev, record]);

      setKnownAttendees(prev => {
        const normalizedRecordName = normalizeText(record.full_name);

        const withoutSameName = prev.filter(
          attendee => normalizeText(attendee.full_name) !== normalizedRecordName
        );

        return [
          {
            id: record.id,
            normalized_name: normalizedRecordName,
            full_name: record.full_name,
            contact_number: record.contact_number || null,
            ministry_group: record.ministry_group || null,
            notes: record.notes || null,
            entered_at: record.entered_at,
          },
          ...withoutSameName,
        ].sort((a, b) => a.full_name.localeCompare(b.full_name));
      });

      setFullName('');
      setContact('');
      setMinistry('');
      setNotes('');
      setNameFocused(false);

      toast.success(`${record.full_name} registered at ${formatTimePH(record.entered_at)}`);

      await showScheduleNoticeForRegistrant(record);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg || 'Failed to register attendance');
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(r: AttendanceRecord) {
    setEditId(r.id);
    setEditName(r.full_name);
    setEditContact(r.contact_number || '');
    setEditMinistry(r.ministry_group || '');
    setEditNotes(r.notes || '');
  }

  async function handleUpdate() {
    if (!editId || !editName.trim()) return toast.error('Name is required');
    if (!editMinistry) return toast.error('Age/Gender group is required');

    setEditConfirm(false);

    try {
      const updated = await updateAttendance(editId, {
        full_name: editName,
        contact_number: editContact,
        ministry_group: editMinistry,
        notes: editNotes,
      });

      setRecords(prev => prev.map(r => r.id === editId ? updated : r));

      setKnownAttendees(prev => {
        const normalizedUpdatedName = normalizeText(updated.full_name);

        const withoutSameName = prev.filter(
          attendee => normalizeText(attendee.full_name) !== normalizedUpdatedName
        );

        return [
          {
            id: updated.id,
            normalized_name: normalizedUpdatedName,
            full_name: updated.full_name,
            contact_number: updated.contact_number || null,
            ministry_group: updated.ministry_group || null,
            notes: updated.notes || null,
            entered_at: updated.entered_at,
          },
          ...withoutSameName,
        ].sort((a, b) => a.full_name.localeCompare(b.full_name));
      });

      setEditId(null);
      toast.success('Updated successfully');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg || 'Failed to update');
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;

    try {
      await deleteAttendance(deleteTarget.id);
      setRecords(prev => prev.filter(r => r.id !== deleteTarget.id));
      toast.success(`${deleteTarget.full_name} removed`);
    } catch {
      toast.error('Failed to delete');
    } finally {
      setDeleteTarget(null);
    }
  }

  const filtered = records.filter(r =>
    r.full_name.toLowerCase().includes(search.toLowerCase()) ||
    (r.ministry_group || '').toLowerCase().includes(search.toLowerCase())
  );

  const attendeeSuggestions = knownAttendees
    .filter(attendee => {
      const typedName = normalizeText(fullName);
      const attendeeName = normalizeText(attendee.full_name);

      if (!typedName) return true;

      return attendeeName.includes(typedName);
    })
    .slice(0, 8);

  const groupCounts = getAttendanceGroupCounts(records);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold text-church-navy">Sunday Attendance</h1>

            <p className="text-sm text-gray-500 mt-1">
              Adults: {groupCounts.adultTotal} · Youth: {groupCounts.youthTotal} · Kids: {groupCounts.childrenTotal}
            </p>

            <p className="text-xs text-gray-400">
              Male: {groupCounts.male} · Female: {groupCounts.female}
            </p>
          </div>

          <input
            type="date"
            value={date}
            onChange={e => {
              setDate(e.target.value);
              setScheduleNotice(null);
            }}
            className="input-field w-auto attendance-input-bordered"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <div className="attendance-summary-card-main">
            <p className="attendance-summary-label">Total</p>
            <p className="attendance-summary-value">{records.length}</p>
            <p className="attendance-summary-sub">Registered</p>
          </div>

          <div className="attendance-summary-card">
            <p className="attendance-summary-label">Adults</p>
            <p className="attendance-summary-value">{groupCounts.adultTotal}</p>
            <p className="attendance-summary-sub">
              M: {groupCounts.adultMale} · F: {groupCounts.adultFemale}
            </p>
          </div>

          <div className="attendance-summary-card">
            <p className="attendance-summary-label">Youth</p>
            <p className="attendance-summary-value">{groupCounts.youthTotal}</p>
            <p className="attendance-summary-sub">
              M: {groupCounts.maleYouth} · F: {groupCounts.femaleYouth}
            </p>
          </div>

          <div className="attendance-summary-card">
            <p className="attendance-summary-label">Kids</p>
            <p className="attendance-summary-value">{groupCounts.childrenTotal}</p>
            <p className="attendance-summary-sub">
              M: {groupCounts.maleChild} · F: {groupCounts.femaleChild}
            </p>
          </div>

          <div className="attendance-summary-card">
            <p className="attendance-summary-label">Male</p>
            <p className="attendance-summary-value">{groupCounts.male}</p>
            <p className="attendance-summary-sub">All male</p>
          </div>

          <div className="attendance-summary-card">
            <p className="attendance-summary-label">Female</p>
            <p className="attendance-summary-value">{groupCounts.female}</p>
            <p className="attendance-summary-sub">All female</p>
          </div>
        </div>
      </div>

      <form noValidate onSubmit={handleSubmit} className="card attendance-bordered-card">
        <h2 className="font-semibold text-primary mb-4">Register Attendee</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="text-sm font-medium text-gray-600 mb-1 block">
              Full Name <span className="text-red-500">*</span>
            </label>

            <div className="relative">
              <input
                list="known-attendee-names"
                value={fullName}
                onChange={e => handleFullNameChange(e.target.value)}
                onFocus={() => setNameFocused(true)}
                onBlur={() => {
                  window.setTimeout(() => setNameFocused(false), 150);
                }}
                placeholder="Type or choose your name"
                className="input-field attendance-input-bordered"
                autoComplete="name"
              />

              <datalist id="known-attendee-names">
                {knownAttendees.map(attendee => (
                  <option key={attendee.id} value={attendee.full_name} />
                ))}
              </datalist>

              {nameFocused && attendeeSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 z-40 rounded-xl border border-slate-300 bg-white shadow-lg overflow-hidden max-h-72 overflow-y-auto">
                  {attendeeSuggestions.map(attendee => (
                    <button
                      key={attendee.id}
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => applyKnownAttendee(attendee)}
                      className="w-full text-left px-3 py-2 hover:bg-primary-light transition-colors border-b border-slate-200 last:border-b-0"
                    >
                      <p className="font-semibold text-church-navy text-sm">
                        {attendee.full_name}
                      </p>

                      <p className="text-[11px] text-gray-400">
                        {attendee.ministry_group || 'No group saved'}
                        {attendee.contact_number ? ` · ${attendee.contact_number}` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <p className="text-[11px] text-gray-400 mt-1">
              Start typing and tap your name if you already attended before.
            </p>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-600 mb-1 block">
              Contact Number
            </label>

            <input
              value={contact}
              onChange={e => setContact(e.target.value)}
              placeholder="Optional"
              className="input-field attendance-input-bordered"
              type="tel"
            />
          </div>

          <div>
            <label className="text-sm font-medium text-gray-600 mb-1 block">
              Age/Gender Group <span className="text-red-500">*</span>
            </label>

            <select
              value={ministry}
              onChange={e => setMinistry(e.target.value)}
              className="input-field attendance-input-bordered"
            >
              <option value="">Select group</option>
              {ATTENDANCE_GROUPS.map(group => (
                <option key={group} value={group}>
                  {group}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="text-sm font-medium text-gray-600 mb-1 block">
              Notes
            </label>

            <input
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Optional"
              className="input-field attendance-input-bordered"
            />
          </div>
        </div>

        <button type="submit" disabled={submitting} className="btn-primary mt-4 w-full sm:w-auto">
          {submitting ? 'Registering...' : 'Register Attendance'}
        </button>
      </form>

      {scheduleNotice && (
        <div className="card attendance-bordered-card border-2 border-primary/30 bg-primary-light">
          <div className="flex items-start gap-3">
            <div className="text-3xl">🔔</div>

            <div className="flex-1">
              <p className="text-xs font-bold text-primary uppercase tracking-wide">
                {scheduleNotice.date === today ? 'Today’s Schedule Reminder' : 'Schedule Reminder'}
              </p>

              <h2 className="text-lg font-bold text-church-navy mt-1">
                {scheduleNotice.name}, you are scheduled.
              </h2>

              <div className="mt-3 flex flex-col gap-2">
                {scheduleNotice.assignments.map((assignment, index) => (
                  <div
                    key={`${assignment.position}-${index}`}
                    className="rounded-lg bg-white/70 border border-slate-300 p-3"
                  >
                    <p className="font-bold text-primary">
                      {assignment.position}
                    </p>

                    <p className="text-xs text-gray-500 mt-0.5">
                      {assignment.title}
                      {assignment.activity ? ` · ${assignment.activity}` : ''}
                    </p>

                    {assignment.notes && (
                      <p className="text-xs text-gray-400 mt-1">
                        Notes: {assignment.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setScheduleNotice(null)}
                className="btn-secondary text-xs mt-3"
              >
                Hide Reminder
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="card attendance-bordered-card">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <div>
            <h2 className="font-semibold text-primary">
              {filtered.length} Attendee{filtered.length !== 1 ? 's' : ''} — {date}
            </h2>

            <p className="text-xs text-gray-400 mt-1">
              Adults: {groupCounts.adultTotal} · Youth: {groupCounts.youthTotal} · Kids: {groupCounts.childrenTotal}
            </p>
          </div>

          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search name or group..."
            className="input-field attendance-input-bordered w-full sm:w-64"
          />
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : filtered.length === 0 ? (
          <div className="text-center py-10 text-gray-400">
            <p className="text-4xl mb-2">🙏</p>
            <p>No attendance recorded for this date yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-300">
                  <th className="text-left py-2 px-3 text-gray-500 font-medium">#</th>
                  <th className="text-left py-2 px-3 text-gray-500 font-medium">Name</th>
                  <th className="text-left py-2 px-3 text-gray-500 font-medium hidden sm:table-cell">Group</th>
                  <th className="text-left py-2 px-3 text-gray-500 font-medium">Time</th>
                  <th className="text-left py-2 px-3 text-gray-500 font-medium">Actions</th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((r, i) => (
                  <tr key={r.id} className="border-b border-slate-200 hover:bg-primary-light transition-colors">
                    {editId === r.id ? (
                      <>
                        <td className="py-2 px-3 text-gray-400">{i + 1}</td>

                        <td className="py-2 px-3" colSpan={2}>
                          <div className="flex flex-col gap-1">
                            <input
                              value={editName}
                              onChange={e => setEditName(e.target.value)}
                              className="input-field attendance-input-bordered text-xs py-1"
                              placeholder="Name"
                            />

                            <div className="flex gap-1 flex-col sm:flex-row">
                              <input
                                value={editContact}
                                onChange={e => setEditContact(e.target.value)}
                                className="input-field attendance-input-bordered text-xs py-1"
                                placeholder="Contact"
                              />

                              <select
                                value={editMinistry}
                                onChange={e => setEditMinistry(e.target.value)}
                                className="input-field attendance-input-bordered text-xs py-1"
                              >
                                <option value="">Group</option>
                                {ATTENDANCE_GROUPS.map(group => (
                                  <option key={group} value={group}>
                                    {group}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <input
                              value={editNotes}
                              onChange={e => setEditNotes(e.target.value)}
                              className="input-field attendance-input-bordered text-xs py-1"
                              placeholder="Notes"
                            />
                          </div>
                        </td>

                        <td className="py-2 px-3">{formatTimePH(r.entered_at)}</td>

                        <td className="py-2 px-3">
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => setEditConfirm(true)}
                              className="text-xs bg-primary text-white px-2 py-1 rounded border border-primary"
                            >
                              Save
                            </button>

                            <button
                              type="button"
                              onClick={() => setEditId(null)}
                              className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded border border-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-2 px-3 text-gray-400">{i + 1}</td>

                        <td className="py-2 px-3 font-medium">
                          {r.full_name}

                          <div className="sm:hidden mt-1">
                            <span className="text-[11px] bg-primary-light text-primary px-2 py-0.5 rounded-full border border-primary/20">
                              {r.ministry_group || 'No group'}
                            </span>
                          </div>

                          {r.notes && <p className="text-xs text-gray-400">{r.notes}</p>}
                        </td>

                        <td className="py-2 px-3 text-gray-500 hidden sm:table-cell">
                          {r.ministry_group || '—'}
                        </td>

                        <td className="py-2 px-3 text-gray-500 whitespace-nowrap">
                          {formatTimePH(r.entered_at)}
                        </td>

                        <td className="py-2 px-3">
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(r)}
                              className="attendance-action-button text-xs text-primary hover:underline"
                            >
                              Edit
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              className="attendance-action-button text-xs text-red-500 hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {deleteTarget && (
        <ConfirmModal
          title="Remove Attendee"
          message={`Remove "${deleteTarget.full_name}" from ${date}?`}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
          confirmLabel="Remove"
          danger
        />
      )}

      {editConfirm && (
        <ConfirmModal
          title="Save Changes"
          message={`Update attendee name to "${editName}"?`}
          onConfirm={handleUpdate}
          onCancel={() => setEditConfirm(false)}
          confirmLabel="Save"
        />
      )}
    </div>
  );
}