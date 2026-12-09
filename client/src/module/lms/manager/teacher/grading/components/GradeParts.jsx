import { useState } from "react";
import {
  Alert,
  Button,
  Flex,
  InputNumber,
  Popover,
  Space,
  Tooltip,
  Typography,
} from "antd";
import { PaintBucket } from "lucide-react";

import { museColors, museRadius } from "../../../../../../config/theme";
import { isEmptyValue } from "../gradingUtils";

const { Text } = Typography;

/** Fokus ke sel di baris berikutnya (Enter) supaya guru bisa mengetik cepat ke bawah. */
const focusNextRow = (gridId, colIndex, rowIndex) => {
  const next = document.getElementById(`${gridId}-${colIndex}-${rowIndex + 1}`);
  if (next) {
    next.focus();
    next.select?.();
  }
};

export const ScoreInput = ({
  gridId,
  colIndex,
  rowIndex,
  value,
  changed,
  kkm,
  label,
  onChange,
  width = 76,
}) => {
  const below = kkm && !isEmptyValue(value) && Number(value) < Number(kkm);
  return (
    <InputNumber
      id={`${gridId}-${colIndex}-${rowIndex}`}
      aria-label={label}
      min={0}
      max={100}
      precision={0}
      controls={false}
      placeholder='-'
      value={isEmptyValue(value) ? null : value}
      onChange={(next) => onChange(isEmptyValue(next) ? null : next)}
      onPressEnter={() => focusNextRow(gridId, colIndex, rowIndex)}
      style={{
        width,
        background: changed ? museColors.primarySoft : undefined,
        borderColor: changed ? museColors.primary : undefined,
      }}
      styles={{
        input: {
          textAlign: "center",
          fontWeight: 600,
          color: below ? museColors.danger : museColors.text,
        },
      }}
    />
  );
};

export const StudentCell = ({ name, nis }) => (
  <div style={{ minWidth: 0 }}>
    <Text strong ellipsis={{ tooltip: name }} style={{ display: "block", maxWidth: "100%" }}>
      {name}
    </Text>
    <Text type='secondary' style={{ fontSize: 12 }}>
      NIS {nis || "-"}
    </Text>
  </div>
);

/** Isi satu kolom sekaligus: hanya sel kosong, atau timpa semua. */
export const FillColumnButton = ({ label, onFill }) => {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(null);

  const apply = (overwrite) => {
    if (isEmptyValue(value)) return;
    onFill(value, overwrite);
    setOpen(false);
    setValue(null);
  };

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger='click'
      title={`Isi kolom ${label}`}
      content={
        <Space vertical size={8} style={{ width: 220 }}>
          <InputNumber
            autoFocus
            min={0}
            max={100}
            precision={0}
            placeholder='Nilai 0–100'
            value={value}
            onChange={setValue}
            onPressEnter={() => apply(false)}
            style={{ width: "100%" }}
          />
          <Flex gap={8}>
            <Button size='small' type='primary' block disabled={isEmptyValue(value)} onClick={() => apply(false)}>
              Isi yang kosong
            </Button>
            <Button size='small' block disabled={isEmptyValue(value)} onClick={() => apply(true)}>
              Timpa semua
            </Button>
          </Flex>
        </Space>
      }
    >
      <Tooltip title={`Isi kolom ${label} sekaligus`}>
        <Button
          type='text'
          size='small'
          aria-label={`Isi kolom ${label} sekaligus`}
          icon={<PaintBucket size={14} />}
        />
      </Tooltip>
    </Popover>
  );
};

export const UnsavedAlert = ({ count, saving, onSave, onDiscard }) =>
  count > 0 ? (
    <Alert
      type='warning'
      showIcon
      style={{ borderRadius: museRadius.item }}
      title={`${count} nilai diubah dan belum disimpan`}
      description='Perubahan baru masuk ke database setelah Anda klik Simpan.'
      action={
        <Space wrap>
          <Button size='small' onClick={onDiscard} disabled={saving}>
            Batalkan
          </Button>
          <Button size='small' type='primary' loading={saving} onClick={onSave}>
            Simpan
          </Button>
        </Space>
      }
    />
  ) : null;

export const ColTitle = ({ children }) => (
  <span style={{ textTransform: "uppercase", whiteSpace: "nowrap" }}>{children}</span>
);
