// Daftar anak (orang tua) dari /home + anak terpilih. Untuk siswa: kosong.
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
  const children = isParent ? home.data.children ?? EMPTY : EMPTY;
  const students = isParent ? children.map((c) => c.student) : EMPTY;
  const selected = pickChild(students, selectedId);

  const select = useCallback((id) => dispatch(childSelected(id)), [dispatch]);

  return { home, isParent, children, students, selected, select };
}
