import { app } from 'electron'
import ffmpegStaticPath from 'ffmpeg-static'
import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, copyFile, mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { VideoExportPayload } from '../../shared/ipc-channels'

async function resolveFfmpegBinary(): Promise<string> {
  const candidates: string[] = []

  if (typeof ffmpegStaticPath === 'string' && ffmpegStaticPath.trim()) {
    const raw = ffmpegStaticPath.trim()
    if (app.isPackaged && raw.includes('app.asar')) {
      candidates.push(raw.replace('app.asar', 'app.asar.unpacked'))
    }
    candidates.push(raw)
  }

  const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  candidates.push(
    join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', exeName),
    join(process.cwd(), 'node_modules', 'ffmpeg-static', exeName)
  )

  for (const candidate of candidates) {
    try {
      await access(candidate, constants.F_OK)
      return candidate
    } catch {
      continue
    }
  }

  throw new Error('未找到内置 FFmpeg 转码程序，请检查 ffmpeg-static 依赖是否完整安装。')
}

function runFfmpegTranscode(
  ffmpegBin: string,
  inputPath: string,
  outputPath: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const args = [
      '-y',
      '-i',
      inputPath,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '30',
      '-movflags',
      '+faststart',
      '-preset',
      'medium',
      '-crf',
      '20',
      '-an',
      outputPath
    ]

    const child = spawn(ffmpegBin, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })

    let stderr = ''
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
      if (stderr.length > 4000) {
        stderr = stderr.slice(-4000)
      }
    })

    child.once('error', (error) => {
      reject(new Error(`启动 FFmpeg 失败：${error.message}`))
    })

    child.once('close', (code) => {
      if (code === 0) {
        resolve()
      } else {
        reject(new Error(`MP4 转码失败（退出码 ${code ?? '未知'}）：${stderr.slice(-240)}`))
      }
    })
  })
}

export async function exportRecordedVideo(
  filePath: string,
  payload: VideoExportPayload
): Promise<void> {
  const bytes = Buffer.from(payload.data)
  if (bytes.length === 0) {
    throw new Error('录屏数据为空，无法导出视频文件')
  }

  await mkdir(dirname(filePath), { recursive: true })

  if (payload.format === 'webm') {
    const tempTarget = `${filePath}.tmp`
    try {
      await writeFile(tempTarget, bytes)
      await rename(tempTarget, filePath)
    } catch (error) {
      await unlink(tempTarget).catch(() => undefined)
      throw error
    }
    return
  }

  const ffmpegBin = await resolveFfmpegBinary()
  const stamp = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
  const tempInput = join(tmpdir(), `archstudio-rec-${stamp}.webm`)
  const tempOutput = join(tmpdir(), `archstudio-rec-${stamp}.mp4`)
  const targetStaging = `${filePath}.tmp`

  try {
    await writeFile(tempInput, bytes)
    await runFfmpegTranscode(ffmpegBin, tempInput, tempOutput)
    // 先复制到目标目录再原子重命名，避免 Windows 跨盘符 rename EXDEV 报错
    await copyFile(tempOutput, targetStaging)
    await rename(targetStaging, filePath)
  } catch (error) {
    await unlink(targetStaging).catch(() => undefined)
    throw error
  } finally {
    await unlink(tempInput).catch(() => undefined)
    await unlink(tempOutput).catch(() => undefined)
  }
}
