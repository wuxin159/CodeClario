export type Change = { side: "before" | "after"; index: number };

// 先跳过相同首尾。普通练习用最长公共子序列定位增删，大段重写不分配平方级内存。
export function changedLines(before: string, after: string) {
  const a = before.split("\n"), b = after.split("\n");
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (endA > start && endB > start && a[endA-1] === b[endB-1]) { endA--; endB--; }
  const n = endA-start, m = endB-start;
  const coarse = n*m > 200000;
  const lengths = new Uint32Array(coarse ? 0 : (n+1)*(m+1));
  const at = (i: number,j: number) => i*(m+1)+j;
  if (!coarse) {
    for (let i=n-1; i>=0; i--) for (let j=m-1; j>=0; j--) {
      lengths[at(i,j)] = a[start+i] === b[start+j]
        ? 1 + lengths[at(i+1,j+1)]
        : Math.max(lengths[at(i+1,j)], lengths[at(i,j+1)]);
    }
  }
  const changes: Change[] = [];
  let i=0, j=0;
  while (i<n || j<m) {
    if (!coarse && i<n && j<m && a[start+i]===b[start+j]) { i++; j++; }
    else if (i<n && (coarse || j===m || lengths[at(i+1,j)]>=lengths[at(i,j+1)]))
      changes.push({side:"before", index:start+i++});
    else changes.push({side:"after", index:start+j++});
  }
  return { changes, coarse };
}
