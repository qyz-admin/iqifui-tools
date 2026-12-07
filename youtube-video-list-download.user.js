// ==UserScript==
// @name         YouTube 播放列表视频信息提取工具
// @namespace    https://github.com/qyz-admin/iqifui-tools
// @version      0.1.0
// @description  循环获取 YouTube 播放列表中的视频地址和标题，并支持导出 TXT 文件
// @author       iqifui
// @match        https://www.youtube.com/*
// @updateURL    https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/youtube-video-list-download.user.js
// @downloadURL  https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/youtube-video-list-download.user.js
// @icon         https://www.dlbunny.com/static/v3_theme_01_asset/app/youtube.webp
// @grant        GM_setClipboard
// @grant        GM_download
// @connect      i.ytimg.com
// @connect      yt3.ggpht.com
// @grant        none
// ==/UserScript==


(function() {
    'use strict';
     // https://www.dlbunny.com/zh-CN/youtube   下载视频工具
    // https://www.dlbunny.com/zh-CN/merge-video
    // ==========================================
    // 【新增 1】：导出为 TXT 文件的核心辅助函数
    // ==========================================
    function exportToTxt(data) {
        if (data.length === 0) return;

        // 组装文本内容（格式：序号、标题、链接，中间用横线隔开）
        let textContent = data.map(item => `${item.序号}. ${item.标题}\n${item.链接}\n--------------------------------------------------`).join('\n');

        // 创建 Blob 对象并触发浏览器下载
        const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'youtube_playlist.txt'; // 下载的文件名
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // 核心提取函数
    function extractPlaylist() {
        // 定位到播放列表容器
        const itemsContainer = document.querySelector('div#items.playlist-items');
        if (!itemsContainer) {
            alert('未找到播放列表容器，请确保当前页面包含 YouTube 播放列表面板！');
            return;
        }

        // 获取所有视频条目
        const videoRenderers = itemsContainer.querySelectorAll('ytd-playlist-panel-video-renderer');
        const results = [];

        videoRenderers.forEach((renderer, index) => {
            const endpoint = renderer.querySelector('a#wc-endpoint');
            const titleSpan = renderer.querySelector('span#video-title');

            if (endpoint && titleSpan) {
                const href = endpoint.getAttribute('href');
                // 拼接完整的 YouTube 播放链接
                const fullUrl = href.startsWith('http') ? href : 'https://www.youtube.com' + href;
                // 获取标题并去除前后多余的空白字符
                const title = titleSpan.textContent.trim();

                results.push({
                    序号: index + 1,
                    标题: title,
                    链接: fullUrl
                });
            }
        });

        if (results.length === 0) {
            alert('未检测到视频条目，请尝试滚动一下播放列表或稍等片刻再试。');
            return;
        }

        // 在控制台输出结构化表格
        console.clear();
        console.log(`=== 成功获取到 ${results.length} 个视频信息 ===`);
        console.table(results);

        // 同时在控制台输出 JSON 格式，方便复制保存
        console.log('JSON 数据：', JSON.stringify(results, null, 2));

        // ==========================================
        // 【新增 2】：在获取到数据后，自动调用导出函数
        // ==========================================
        exportToTxt(results);

        // ==========================================
        // 【修改 1】：更新弹窗提示信息
        // ==========================================
        alert(`成功获取 ${results.length} 个视频！已自动为您下载 TXT 文件，同时可在控制台（F12）查看详细数据。`);
    }

    // 页面加载完成后，在右侧创建一个悬浮按钮
    window.addEventListener('load', () => {
        setTimeout(() => {
            const btn = document.createElement('button');
            // ==========================================
            // 【修改 2】：修改按钮文字，提示用户点击后会导出 TXT
            // ==========================================
            btn.innerText = '获取并导出 TXT';
            btn.style.position = 'fixed';
            btn.style.top = '8px';
            btn.style.right = '240px';
            btn.style.zIndex = '999999';
            btn.style.padding = '10px 16px';
            btn.style.backgroundColor = '#cc0000';
            btn.style.color = '#ffffff';
            btn.style.border = 'none';
            btn.style.borderRadius = '4px';
            btn.style.cursor = 'pointer';
            btn.style.fontWeight = 'bold';
            btn.style.boxShadow = '0 2px 5px rgba(0,0,0,0.3)';

            btn.onclick = extractPlaylist;
            document.body.appendChild(btn);
        }, 2000); // 延迟 2 秒确保 YouTube 动态加载完成
    });
})();
