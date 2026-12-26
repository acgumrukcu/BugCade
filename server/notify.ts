/** Bilgisayarın kendi bildirimi. Metin komuta gömülmez, ayrı parametre olarak geçer. */
import { execFile } from 'node:child_process';

const APPLE = ['on run argv', 'display notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"', 'end run'];

export function notify(title: string, body: string) {
  console.log(`${new Date().toLocaleString('tr-TR')}  ${title}. ${body}`);
  // Bildirim aracı yoksa haber yine terminalde ve oyunda görünür.
  const done = () => {};
  if (process.platform === 'darwin') execFile('osascript', [...APPLE.flatMap((l) => ['-e', l]), title, body], done);
  else if (process.platform === 'linux') execFile('notify-send', [title, body], done);
}
