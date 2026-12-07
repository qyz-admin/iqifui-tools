// ==UserScript==
// @name         抖音主页视频与封面提取器（倒序独立文件夹归档版+videoID）
// @namespace    https://github.com/qyz-admin/iqifui-tools
// @version      1.3
// @description  提取抖音主页作品列表中的作品标题、视频链接（图文笔记自动标注为“图片”）和封面图片链接，支持按文件夹（序号_图片名称_videoID）批量下载封面图；若下载失败则使用纯序号创建文件夹占位并弹窗提示失败的视频链接名称
// @author       iqifui
// @match        https://www.douyin.com/*
// @updateURL    https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/douyin-video-link-download.user.js
// @downloadURL  https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/douyin-video-link-download.user.js
// @grant        GM_setClipboard
// @grant        GM_download
// @connect      douyinpic.com
// @connect      p3-pc-sign.douyinpic.com
// @connect      p9-pc-sign.douyinpic.com
// ==/UserScript==


(function () {
    'use strict';

    // 清理文件/文件夹名中的非法字符（Windows/macOS 通用）
    function sanitizeFilename(name) {
        if (!name) return 'untitled_item';
        return name
            .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
            .replace(/\s+/g, ' ')
            .replace(/[. ]+$/, '') // 避免 Windows 文件夹末尾带点或空格导致路径异常
            .trim()
            .substring(0, 150); // 预留前缀序号及后缀 _videoID 的路径长度空间
    }

    // 核心提取逻辑（适配抖音主页作品列表 DOM 结构，兼容 /video/ 和 /note/）
    function extractDouyinItems() {
        // 优先匹配作品列表 ul[data-e2e="scroll-list"] 下的 li，兜底匹配包含 /video/ 或 /note/ 链接的 li
        let items = Array.from(document.querySelectorAll('ul[data-e2e="scroll-list"] > li'));
        if (items.length === 0) {
            items = Array.from(document.querySelectorAll('li')).filter(li => li.querySelector('a[href*="/video/"], a[href*="/note/"]'));
        }

        const results = [];
        const total = items.length;
        // 动态计算序号补零位数（例如总数 35 -> 2位；总数 120 -> 3位）
        const padLength = Math.max(2, String(total).length);

        items.forEach((item, index) => {
            // 1. 提取作品链接、作品ID并判断类型（图文笔记 /note/ 标注为“图片”）
            const linkEl = item.querySelector('a[href*="/video/"], a[href*="/note/"]');
            const rawHref = linkEl ? linkEl.getAttribute('href') : '';
            let videoUrl = '';
            let videoId = '';

            if (rawHref) {
                // 提取 /video/7482198838401420556 或 /note/7699787096966734706 中的数字 ID
                const idMatch = rawHref.match(/\/(?:video|note)\/(\d+)/);
                if (idMatch && idMatch[1]) {
                    videoId = idMatch[1];
                }

                if (rawHref.includes('/note/')) {
                    videoUrl = '图片';
                } else if (rawHref.startsWith('//')) {
                    videoUrl = `https:${rawHref}`;
                } else if (rawHref.startsWith('http')) {
                    videoUrl = rawHref;
                } else {
                    videoUrl = `https://www.douyin.com${rawHref}`;
                }
            }

            // 2. 提取作品标题（优先取下方文案 p 标签，其次取 img 的 alt 属性）
            const titleEl = item.querySelector('p.RpuhoKEt') || item.querySelector('p.EB3BkdQ8') || item.querySelector('p');
            const imgEl = item.querySelector('img');
            let title = titleEl ? titleEl.textContent.trim() : '';
            if (!title && imgEl && imgEl.getAttribute('alt')) {
                // 去掉 alt 中可能自带的 "作者名：" 前缀
                title = imgEl.getAttribute('alt').replace(/^[^：]+：/, '').trim();
            }

            // 3. 提取封面图片链接
            const imgUrl = imgEl ? (imgEl.getAttribute('src') || imgEl.dataset.src || '') : '';

            // 4. 序号从上往下递减（第一条为 total，最后一条为 1）
            const descNum = total - index;
            const descSeq = String(descNum).padStart(padLength, '0');

            if (videoUrl || imgUrl) {
                results.push({
                    seq: descSeq,          // 递减序号（字符串，已补零）
                    rawSeq: descNum,       // 递减序号（数字）
                    videoId: videoId,      // 作品ID
                    title: title || `douyin_item_${descSeq}`,
                    videoUrl: videoUrl,
                    imageUrl: imgUrl
                });
            }
        });

        return results;
    }

    // 导出为 CSV 文件
    function downloadCSV(data) {
        const headers = ['递减序号,作品ID,作品标题,视频链接,图片链接'];
        const rows = data.map(row => {
            const safeTitle = `"${(row.title || '').replace(/"/g, '""')}"`;
            return `${row.seq},${row.videoId},${safeTitle},${row.videoUrl},${row.imageUrl}`;
        });
        const csvContent = '\uFEFF' + headers.concat(rows).join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `douyin_items_${Date.now()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    // 当图片下载失败时，在对应纯序号文件夹下生成一个占位说明文件，从而在本地创建出该序号文件夹
    function createFallbackSeqFolder(seq, title, videoUrl, reason) {
        return new Promise((resolve) => {
            const noteText = `图片下载失败\n序号: ${seq}\n视频链接名称: ${title}\n视频链接: ${videoUrl || '无'}\n失败原因: ${reason || '网络或链接失效'}\n`;
            const blob = new Blob([noteText], { type: 'text/plain;charset=utf-8' });
            const blobUrl = URL.createObjectURL(blob);
            // 通过 GM_download 写入 "序号/下载失败说明.txt"，触发浏览器自动创建以纯序号命名的文件夹
            GM_download({
                url: blobUrl,
                name: `${seq}/下载失败说明.txt`,
                saveAs: false,
                onload: () => {
                    URL.revokeObjectURL(blobUrl);
                    resolve();
                },
                onerror: () => {
                    URL.revokeObjectURL(blobUrl);
                    resolve();
                },
                ontimeout: () => {
                    URL.revokeObjectURL(blobUrl);
                    resolve();
                }
            });
        });
    }

    // 批量下载图片到本地（成功：递减序号_图片名称_videoID/图片名称.ext；失败：使用纯序号创建文件夹并记录弹窗）
    async function downloadAllImages(data, statusEl, btnEl) {
        if (data.length === 0) {
            statusEl.textContent = '未找到可处理的作品列表，请确认页面已加载内容';
            return;
        }

        if (typeof GM_download === 'undefined') {
            statusEl.textContent = '错误：当前环境不支持 GM_download 创建子文件夹';
            return;
        }

        btnEl.disabled = true;
        btnEl.style.opacity = '0.6';
        btnEl.style.cursor = 'not-allowed';

        let successCount = 0;
        const failedItems = [];

        for (let i = 0; i < data.length; i++) {
            const item = data[i];
            const cleanTitle = sanitizeFilename(item.title);

            // 若本身就没有提取到图片链接，直接走失败兜底逻辑
            if (!item.imageUrl) {
                statusEl.textContent = `处理中 (${i + 1}/${data.length}): [${item.seq}] 无图片链接，创建序号文件夹...`;
                await createFallbackSeqFolder(item.seq, item.title, item.videoUrl, '未提取到图片链接');
                failedItems.push(item);
                await new Promise(r => setTimeout(r, 200));
                continue;
            }

            // 拼接 _videoID 后缀（若成功提取到 ID 则追加 _video7482198838401420556）
            const idSuffix = item.videoId ? `_video=${item.videoId}` : '';

            // 正常下载时的文件夹名：递减序号_作品名称_videoID
            const folderName = `${item.seq}.${cleanTitle}${idSuffix}`;

            // 判断图片后缀（抖音封面链接中常见 .jpeg / .jpg / .webp / .png）
            const extMatch = item.imageUrl.match(/\.(jpeg|jpg|png|webp)(?:\?|~|$)/i);
            const ext = extMatch ? extMatch[1].toLowerCase() : 'jpeg';

            // 完整相对路径：文件夹名/图片名.后缀
            const filePath = `${folderName}/${cleanTitle}.${ext}`;

            statusEl.textContent = `正在下载 (${i + 1}/${data.length}): ${folderName.slice(0, 14)}...`;

            const result = await new Promise((resolve) => {
                GM_download({
                    url: item.imageUrl,
                    name: filePath,
                    saveAs: false,
                    onload: () => {
                        resolve({ ok: true });
                    },
                    onerror: (err) => {
                        console.error(`下载失败 [${filePath}]:`, err);
                        resolve({ ok: false, reason: err && err.error ? err.error : '下载错误' });
                    },
                    ontimeout: () => {
                        console.error(`下载超时 [${filePath}]`);
                        resolve({ ok: false, reason: '下载超时' });
                    }
                });
            });

            if (result.ok) {
                successCount++;
            } else {
                // 图片下载失败：使用纯序号创建文件夹，并记录到失败列表
                statusEl.textContent = `下载失败 (${i + 1}/${data.length})，创建序号文件夹 [${item.seq}]...`;
                await createFallbackSeqFolder(item.seq, item.title, item.videoUrl, result.reason);
                failedItems.push(item);
            }

            // 适当间隔 300ms，避免抖音 CDN 触发频率限制
            await new Promise(r => setTimeout(r, 300));
        }

        btnEl.disabled = false;
        btnEl.style.opacity = '1';
        btnEl.style.cursor = 'pointer';

        if (failedItems.length > 0) {
            statusEl.textContent = `完成！成功 ${successCount} 个，失败 ${failedItems.length} 个（已建序号文件夹）`;
            const failSummary = failedItems
                .map(f => `【序号 ${f.seq}】${f.title}（链接：${f.videoUrl || '无'}）`)
                .join('\n');
            alert(`以下 ${failedItems.length} 个作品的图片下载失败（已使用纯序号创建对应文件夹）：\n\n${failSummary}`);
        } else {
            statusEl.textContent = `下载完成！全部 ${successCount} 个文件夹已保存`;
        }
    }

    // 创建页面悬浮控制面板
    function createFloatingPanel() {
        if (document.getElementById('dy-extractor-panel')) return;

        const panel = document.createElement('div');
        panel.id = 'dy-extractor-panel';
        Object.assign(panel.style, {
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: '999999',
            backgroundColor: '#161823',
            color: '#ffffff',
            padding: '12px 16px',
            borderRadius: '10px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.45)',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: '13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            border: '1px solid rgba(255,255,255,0.15)'
        });

        const statusText = document.createElement('div');
        statusText.textContent = '抖音视频/封面提取器就绪';
        statusText.style.fontWeight = '600';

        const btnGroup = document.createElement('div');
        btnGroup.style.display = 'flex';
        btnGroup.style.flexWrap = 'wrap';
        btnGroup.style.gap = '6px';

        const createBtn = (text, bg, onClick) => {
            const btn = document.createElement('button');
            btn.textContent = text;
            Object.assign(btn.style, {
                backgroundColor: bg,
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                padding: '6px 10px',
                cursor: 'pointer',
                fontSize: '12px',
                fontWeight: '500'
            });
            btn.onclick = onClick;
            return btn;
        };

        const btnExtract = createBtn('提取到控制台', '#fe2c55', () => {
            const data = extractDouyinItems();
            console.clear();
            console.log(`共提取到 ${data.length} 条抖音作品数据（序号已倒序）：`);
            console.table(data);
            statusText.textContent = `已提取 ${data.length} 条 (详见 F12 控制台)`;
        });

        const btnCopy = createBtn('复制 JSON', '#3ea6ff', () => {
            const data = extractDouyinItems();
            if (typeof GM_setClipboard !== 'undefined') {
                GM_setClipboard(JSON.stringify(data, null, 2));
            } else {
                navigator.clipboard.writeText(JSON.stringify(data, null, 2));
            }
            statusText.textContent = `已复制 ${data.length} 条 JSON 到剪贴板`;
        });

        const btnCsv = createBtn('导出 CSV', '#2ba640', () => {
            const data = extractDouyinItems();
            downloadCSV(data);
            statusText.textContent = `已导出 ${data.length} 条为 CSV`;
        });

        const btnDownloadImgs = createBtn('倒序文件夹下载封面', '#ff8c00', () => {
            const data = extractDouyinItems();
            downloadAllImages(data, statusText, btnDownloadImgs);
        });

        btnGroup.append(btnExtract, btnCopy, btnCsv, btnDownloadImgs);
        panel.append(statusText, btnGroup);
        document.body.appendChild(panel);
    }

    // 兼容抖音单页应用（SPA）动态路由与加载
    function init() {
        createFloatingPanel();
        setInterval(() => {
            if (!document.getElementById('dy-extractor-panel')) {
                createFloatingPanel();
            }
        }, 2000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setTimeout(init, 1000));
    } else {
        setTimeout(init, 1000);
    }
})();
