import JSZip from 'jszip'
import { rename, unlink, writeFile } from 'node:fs/promises'
import type { PptxExportPayload } from '../../shared/ipc-channels'

const SLIDE_WIDTH_EMU = 12192000 // 13.333 in (16:9 widescreen)
const SLIDE_HEIGHT_EMU = 6858000 // 7.5 in

function escapeXml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function decodePngDataUrl(dataUrl: string): Buffer | null {
  const match = dataUrl.match(/^data:image\/(?:png|jpeg|jpg);base64,(.+)$/i)
  if (!match || !match[1]) return null
  return Buffer.from(match[1], 'base64')
}

function buildContentTypesXml(slideCount: number): string {
  const slideOverrides = Array.from({ length: slideCount }, (_, i) => {
    const num = i + 1
    return `<Override PartName="/ppt/slides/slide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/notesSlides/notesSlide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`
  }).join('\n  ')

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideOverrides}
</Types>`
}

function buildRootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
}

function buildPresentationXml(slideCount: number): string {
  const sldIds = Array.from({ length: slideCount }, (_, i) => {
    const id = 256 + i
    const rId = `rId${i + 3}`
    return `<p:sldId id="${id}" r:id="${rId}"/>`
  }).join('\n    ')

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst>
  <p:sldIdLst>
    ${sldIds}
  </p:sldIdLst>
  <p:sldSz cx="${SLIDE_WIDTH_EMU}" cy="${SLIDE_HEIGHT_EMU}"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
}

function buildPresentationRelsXml(slideCount: number): string {
  const slideRels = Array.from({ length: slideCount }, (_, i) => {
    const num = i + 1
    return `<Relationship Id="rId${i + 3}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${num}.xml"/>`
  }).join('\n  ')

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>
  ${slideRels}
</Relationships>`
}

function buildThemeXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Stratum Studio">
  <a:themeElements>
    <a:clrScheme name="Stratum">
      <a:dk1><a:srgbClr val="0F172A"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="334155"/></a:dk2>
      <a:lt2><a:srgbClr val="F8FAFC"/></a:lt2>
      <a:accent1><a:srgbClr val="2563EB"/></a:accent1>
      <a:accent2><a:srgbClr val="0D9488"/></a:accent2>
      <a:accent3><a:srgbClr val="D97706"/></a:accent3>
      <a:accent4><a:srgbClr val="E11D48"/></a:accent4>
      <a:accent5><a:srgbClr val="7C3AED"/></a:accent5>
      <a:accent6><a:srgbClr val="64748B"/></a:accent6>
      <a:hlink><a:srgbClr val="2563EB"/></a:hlink>
      <a:folHlink><a:srgbClr val="1D4ED8"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="StratumFont">
      <a:majorFont><a:latin typeface="Microsoft YaHei UI"/><a:ea typeface="Microsoft YaHei UI"/><a:cs typeface="Microsoft YaHei UI"/></a:majorFont>
      <a:minorFont><a:latin typeface="Microsoft YaHei UI"/><a:ea typeface="Microsoft YaHei UI"/><a:cs typeface="Microsoft YaHei UI"/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="StratumFmt">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`
}

function buildSlideMasterXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="F8FAFC"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
}

function buildSlideMasterRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`
}

function buildSlideLayoutXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`
}

function buildSlideLayoutRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
}

function buildNotesMasterXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notesMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
</p:notesMaster>`
}

function buildNotesMasterRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`
}

function buildTextBoxShape(params: {
  id: number
  name: string
  x: number
  y: number
  cx: number
  cy: number
  text: string
  fontSizePt: number
  bold?: boolean
  colorHex?: string
  align?: 'l' | 'ctr'
}): string {
  const paras = params.text
    .split(/\r?\n/)
    .map(
      (line) =>
        `<a:p><a:pPr algn="${params.align ?? 'l'}"/><a:r><a:rPr lang="zh-CN" sz="${params.fontSizePt * 100}" b="${params.bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${params.colorHex ?? '0F172A'}"/></a:solidFill></a:rPr><a:t>${escapeXml(line)}</a:t></a:r></a:p>`
    )
    .join('')

  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${params.id}" name="${escapeXml(params.name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr><a:xfrm><a:off x="${params.x}" y="${params.y}"/><a:ext cx="${params.cx}" cy="${params.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
    <p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720"/><a:lstStyle/>${paras}</p:txBody>
  </p:sp>`
}

function buildSlideXml(params: {
  title: string
  subtitle?: string
  hasImage: boolean
  isCover?: boolean
  footerText: string
}): string {
  const shapes: string[] = []
  let nextId = 2

  if (params.isCover && !params.hasImage) {
    shapes.push(
      buildTextBoxShape({
        id: nextId++,
        name: 'CoverTitle',
        x: 914400,
        y: 2200000,
        cx: SLIDE_WIDTH_EMU - 1828800,
        cy: 900000,
        text: params.title,
        fontSizePt: 34,
        bold: true,
        colorHex: '0F172A',
        align: 'ctr'
      })
    )
    if (params.subtitle) {
      shapes.push(
        buildTextBoxShape({
          id: nextId++,
          name: 'CoverSub',
          x: 1371600,
          y: 3250000,
          cx: SLIDE_WIDTH_EMU - 2743200,
          cy: 900000,
          text: params.subtitle,
          fontSizePt: 16,
          colorHex: '475569',
          align: 'ctr'
        })
      )
    }
  } else {
    shapes.push(
      buildTextBoxShape({
        id: nextId++,
        name: 'SlideTitle',
        x: 548640,
        y: 274320,
        cx: SLIDE_WIDTH_EMU - 1097280,
        cy: 500000,
        text: params.title,
        fontSizePt: 20,
        bold: true,
        colorHex: '0F172A'
      })
    )
    if (params.subtitle) {
      shapes.push(
        buildTextBoxShape({
          id: nextId++,
          name: 'SlideSubtitle',
          x: 548640,
          y: 740000,
          cx: SLIDE_WIDTH_EMU - 1097280,
          cy: 340000,
          text: params.subtitle,
          fontSizePt: 12,
          colorHex: '64748B'
        })
      )
    }
    if (params.hasImage) {
      const topY = params.subtitle ? 1120000 : 860000
      const picH = SLIDE_HEIGHT_EMU - topY - 480000
      const picW = SLIDE_WIDTH_EMU - 1097280
      shapes.push(`<p:pic>
        <p:nvPicPr><p:cNvPr id="${nextId++}" name="ArchCapture"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId3"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="548640" y="${topY}"/><a:ext cx="${picW}" cy="${picH}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic>`)
    }
  }

  shapes.push(
    buildTextBoxShape({
      id: nextId,
      name: 'Footer',
      x: 548640,
      y: SLIDE_HEIGHT_EMU - 360000,
      cx: SLIDE_WIDTH_EMU - 1097280,
      cy: 260000,
      text: params.footerText,
      fontSizePt: 10,
      colorHex: '94A3B8'
    })
  )

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="F8FAFC"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      ${shapes.join('\n      ')}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`
}

function buildSlideRelsXml(slideNum: number, hasImage: boolean): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${slideNum}.xml"/>
  ${hasImage ? `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/slide${slideNum}.png"/>` : ''}
</Relationships>`
}

function buildNotesSlideXml(notes: string): string {
  const safeNotes = notes.trim() || '（本页暂无演讲备注）'
  const paras = safeNotes
    .split(/\r?\n/)
    .map(
      (line) => `<a:p><a:r><a:rPr lang="zh-CN" sz="1200"/><a:t>${escapeXml(line)}</a:t></a:r></a:p>`
    )
    .join('')

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="NotesText"/><p:cNvSpPr txBox="1"/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="4343400"/><a:ext cx="5486400" cy="4114800"/></a:xfrm></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:notes>`
}

function buildNotesSlideRelsXml(slideNum: number): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${slideNum}.xml"/>
</Relationships>`
}

export async function exportProjectPptx(
  filePath: string,
  payload: PptxExportPayload
): Promise<void> {
  const { project, slides } = payload
  const effectiveSlides =
    slides.length > 0
      ? slides
      : [
          {
            title: project.name,
            subtitle: project.description || '层构 Stratum 全栈系统架构方案',
            notes: '由层构 Stratum 自动生成汇报幻灯片',
            isCover: true
          }
        ]

  const zip = new JSZip()
  zip.file('[Content_Types].xml', buildContentTypesXml(effectiveSlides.length))
  zip.file('_rels/.rels', buildRootRelsXml())
  zip.file('ppt/presentation.xml', buildPresentationXml(effectiveSlides.length))
  zip.file('ppt/_rels/presentation.xml.rels', buildPresentationRelsXml(effectiveSlides.length))
  zip.file('ppt/theme/theme1.xml', buildThemeXml())
  zip.file('ppt/slideMasters/slideMaster1.xml', buildSlideMasterXml())
  zip.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', buildSlideMasterRelsXml())
  zip.file('ppt/slideLayouts/slideLayout1.xml', buildSlideLayoutXml())
  zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', buildSlideLayoutRelsXml())
  zip.file('ppt/notesMasters/notesMaster1.xml', buildNotesMasterXml())
  zip.file('ppt/notesMasters/_rels/notesMaster1.xml.rels', buildNotesMasterRelsXml())

  const exportedAt = new Date().toLocaleDateString('zh-CN')
  effectiveSlides.forEach((slide, index) => {
    const num = index + 1
    const imgBuf = slide.imageDataUrl ? decodePngDataUrl(slide.imageDataUrl) : null
    const hasImage = Boolean(imgBuf)
    if (imgBuf) {
      zip.file(`ppt/media/slide${num}.png`, imgBuf)
    }
    zip.file(
      `ppt/slides/slide${num}.xml`,
      buildSlideXml({
        title: slide.title,
        subtitle: slide.subtitle,
        hasImage,
        isCover: slide.isCover,
        footerText: `${project.name} · 层构 Stratum · ${exportedAt} · 第 ${num}/${effectiveSlides.length} 页`
      })
    )
    zip.file(`ppt/slides/_rels/slide${num}.xml.rels`, buildSlideRelsXml(num, hasImage))
    zip.file(`ppt/notesSlides/notesSlide${num}.xml`, buildNotesSlideXml(slide.notes ?? ''))
    zip.file(`ppt/notesSlides/_rels/notesSlide${num}.xml.rels`, buildNotesSlideRelsXml(num))
  })

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  })

  const tempPath = `${filePath}.tmp`
  try {
    await writeFile(tempPath, buffer)
    await rename(tempPath, filePath)
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    throw error
  }
}
