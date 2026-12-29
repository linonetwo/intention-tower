import { useTranslation } from 'react-i18next';
import { furnitureImage, furnitureSizes, type FurnitureKind } from '../components/scene/furniture';

export const furnitureNames: Record<FurnitureKind, [string, string]> = {
  mat: ['地垫', 'Mat'], 'low-table': ['矮桌', 'Low table'], chair: ['椅子', 'Chair'],
  desk: ['书桌', 'Desk'], cabinet: ['柜子', 'Cabinet'], worktable: ['工作台', 'Worktable'],
  'computer-desk': ['电脑桌', 'Computer desk'],
};

export function FurnitureSelect({ value, adding, clearable, change }: {
  value?: string;
  adding?: boolean;
  clearable?: boolean;
  change: (kind: FurnitureKind | '') => void;
}) {
  const en = useTranslation().i18n.language === 'en';
  const kinds = Object.keys(furnitureSizes) as FurnitureKind[];
  const current = kinds.find(kind => kind === value);
  return <>
    <label className="stg-field">
      {adding ? (en ? 'Standalone furniture' : '独立家具') : (en ? 'Furniture' : '家具外观')}
      <select data-testid={adding ? 'stage-new-furniture' : 'stage-furniture'} value={current ?? ''}
        onChange={e => change(e.target.value as FurnitureKind | '')}>
        {clearable && <option value="">{en ? 'None' : '无'}</option>}
        {kinds.map(kind => <option key={kind} value={kind}>{furnitureNames[kind][en ? 1 : 0]}</option>)}
      </select>
    </label>
    {current && <img src={furnitureImage(current)} alt="" width="54" height="40" style={{ objectFit: 'contain' }} />}
  </>;
}
