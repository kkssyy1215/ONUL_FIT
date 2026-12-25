const MAX_SIDE = 768;

// 원본 대신 줄인 사진만 보냅니다. 전송량과 AI 분석 비용이 줄고, 사진에 든 위치 정보도 빠집니다.
export async function toSmallJpeg(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('이 사진은 열 수 없어요. JPG나 PNG 사진을 골라 주세요.');
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('이 브라우저에서는 사진을 등록할 수 없어요.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.82);
}
