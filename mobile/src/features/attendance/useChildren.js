// Siswa yang datanya ditampilkan layar menu, dari /home.
// Orang tua: daftar anak + anak terpilih (ChildSwitcher).
// Siswa: `students` kosong (ChildSwitcher tersembunyi) dan `selected` adalah
// dirinya sendiri, jadi layar menu yang sama bisa dipakai kedua role. Server
// mengabaikan student_id untuk siswa (docs/RANCANGAN.md §4.4).
import { useCallback } from "react";
import { useDispatch, useSelector } from "react-redux";

import { useGetHomeQuery } from "../home/api";
import { childSelected, pickChild, selectSelectedChildId } from "./childSlice";

const EMPTY = [];

export function useChildren() {
  const dispatch = useDispatch();
  const home = useGetHomeQuery();
  const selectedId = useSelector(selectSelectedChildId);

  const isParent = home.data?.role === "parent";
  const isStudent = home.data?.role === "student";
  const children = isParent ? home.data.children ?? EMPTY : EMPTY;
  const students = isParent ? children.map((c) => c.student) : EMPTY;
  const selected = isParent
    ? pickChild(students, selectedId)
    : isStudent
      ? home.data.student ?? null
      : null;

  const select = useCallback((id) => dispatch(childSelected(id)), [dispatch]);

  return { home, isParent, isStudent, children, students, selected, select };
}
