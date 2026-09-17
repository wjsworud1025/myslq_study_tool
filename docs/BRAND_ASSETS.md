# 설치용 이미지 제작 기록

2026-09-15. 내장 image_gen 도구 사용. 프로젝트의 청록색 UI에 맞춰 별과 데이터베이스를 결합한 새 그림을 제작했습니다.

- `build/icon-source.png`: 생성 원본. `build/icon.ico`: 16/24/32/48/64/128/256 크기의 Windows 아이콘. `build/icon.png`: 256px 미리보기.
- `build/installer-source.png`: 설치 화면 그림 원본. `build/installerSidebar.bmp`: NSIS용 164×314 RGB 비트맵.
- `build/personal.json`, `build/installer.nsh`: 앱·설치·제거 아이콘과 한국어 환영/완료 화면에 연결.
- `scripts/prepare-brand-assets.py`: 생성 이미지를 ICO/PNG/BMP 규격으로 변환합니다. 외부 생성 원본이 없어도 프로젝트 내 원본으로 재생성할 수 있습니다.

## 최종 생성 프롬프트

Icon:

> Use case: logo-brand. Create a finished square Windows desktop app icon for Astara DB Studio, a clean Korean SQL database IDE whose interface uses deep forest teal and warm off-white. One bold memorable geometric mark combining a four-point navigation star with three stacked database layers. Flat crisp professional vector-like silhouette, deep teal rounded square background filling canvas, ivory mark with restrained mint accent. Extremely legible at 32px, generous margins, no letters, no text, no tiny lines, no mockup, no surrounding desktop, single icon centered. Output square 1024x1024.

Installer:

> Use case: stylized-concept. Asset type: vertical sidebar illustration for the Windows installer of Astara DB Studio, a professional SQL database IDE. Create a tall narrow 1:3 composition, dark forest teal full-bleed opaque background. Elegant ivory and mint sculptural stack of three database cylinders at the lower third, a single four-point ivory star floating above, subtle architectural orbital arcs and tiny precise grid points. Calm refined desktop software identity, clean edges, restrained soft studio light. Large quiet dark teal space in the upper half, no words, no letters, no UI mockup, no border, no watermark. Composition must remain clear when resized to 164x314 pixels.
