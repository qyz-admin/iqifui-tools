// ==UserScript==
// @name         小满CRM海关数据通用导出工具（含进出口判断）
// @namespace    https://github.com/qyz-admin/iqifui-tools
// @version      3.3.0
// @description  强制显示悬浮面板，支持单页与自动翻页批量导出，公司与国家分列，自动判断进出口类型
// @author       iqifui
// @match        *://*.xiaoman.cn/*
// @match        *://*.okki.com/*
// @updateURL    https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/xiaoman-crm-customs-data-export-tool.js
// @downloadURL  https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/xiaoman-crm-customs-data-export-tool.js
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    // 强制创建悬浮控制面板
    function createExportButtons() {
        if (document.getElementById('custom-panel')) return;

        const panel = document.createElement('div');
        panel.id = 'custom-panel';
        panel.style.position = 'fixed';
        panel.style.top = '120px';
        panel.style.right = '20px';
        panel.style.zIndex = '9999999';
        panel.style.display = 'flex';
        panel.style.flexDirection = 'column';
        panel.style.gap = '8px';
        panel.style.background = 'rgba(255, 255, 255, 0.9)';
        panel.style.padding = '10px';
        panel.style.borderRadius = '8px';
        panel.style.boxShadow = '0 4px 16px rgba(0,0,0,0.2)';

        // 按钮1：导出当前页
        const btnSingle = document.createElement('button');
        btnSingle.innerHTML = '📥 导出当前页数据';
        styleButton(btnSingle, '#118CCE');
        btnSingle.onclick = () => parseCurrentPageData(true);

        // 按钮2：自动翻页批量导出
        const btnAuto = document.createElement('button');
        btnAuto.innerHTML = '🚀 自动翻页批量导出';
        styleButton(btnAuto, '#0C981A');
        btnAuto.onclick = startAutoPaginationExport;

        panel.appendChild(btnSingle);
        panel.appendChild(btnAuto);
        document.body.appendChild(panel);
        console.log('【油猴助手】导出控制面板已成功强制加载！');
    }

    function styleButton(btn, bgColor) {
        btn.style.padding = '10px 14px';
        btn.style.backgroundColor = bgColor;
        btn.style.color = '#fff';
        btn.style.border = 'none';
        btn.style.borderRadius = '4px';
        btn.style.cursor = 'pointer';
        btn.style.fontSize = '13px';
        btn.style.fontWeight = 'bold';
    }

    // 获取当前页面顶部筛选选中的国家
    function getCurrentFilterCountry() {
        const countryItem = document.querySelector('.okki-select-selection-item[title]');
        return countryItem ? countryItem.getAttribute('title').trim() : '全部国家';
    }

    // 提取单页数据的核心函数
    function extractRowsData() {
        const rows = document.querySelectorAll('.okki-table-body tr.okki-table-row, tr.okki-table-row');
        let pageData = [];

        rows.forEach(row => {
            const cells = row.querySelectorAll('td.okki-table-cell, td');
            if (cells.length >= 9) {
                const date = cells[0].getAttribute('title') || cells[0].innerText.trim();
                const product = (cells[1].getAttribute('title') || cells[1].innerText.trim()).toLowerCase(); // 贸易产品转大写示例
                const hsCode = cells[2].getAttribute('title') || cells[2].innerText.trim();

                // 4. 采购商及国家（独立拆分）
                const buyerElem = cells[3].querySelector('.click-hover-color span') || cells[3];
                const buyerCountryElem = cells[3].querySelector('.flag-icon + span');
                const buyer = buyerElem ? buyerElem.innerText.trim().toLowerCase() : '';
                const buyerCountry = buyerCountryElem ? buyerCountryElem.innerText.trim() : '';

                // 5. 供应商及国家（独立拆分）
                const supplierElem = cells[4].querySelector('.click-hover-color span') || cells[4];
                const supplierCountryElem = cells[4].querySelector('.flag-icon + span');
                const supplier = supplierElem ? supplierElem.innerText.trim().toLowerCase() : '';
                const supplierCountry = supplierCountryElem ? supplierCountryElem.innerText.trim() : '';

                const amount = cells[5].innerText.trim().replace(/\n/g, '');
                const weight = cells[6].innerText.trim().replace(/\n/g, '');
                const quantity = cells[7].innerText.trim().replace(/\n/g, '');

                // 9. 数据来源
                const source = cells[8].getAttribute('title') || cells[8].innerText.trim();

                // 【新增逻辑】判断进出口类型
                let importExportType = '';
                if (source.includes('进口')) {
                    importExportType = '进口';
                } else if (source.includes('出口')) {
                    importExportType = '出口';
                } else {
                    // 备用：从网页 URL 参数判断（IMPDAT 代表进口）
                    const urlParams = new URLSearchParams(window.location.search);
                    const dataType = urlParams.get('data_type');
                    importExportType = (dataType === 'IMPDAT') ? '进口' : '出口';
                }

                const rowData = [
                    '"' + date + '"',
                    '"' + product.replace(/"/g, '""') + '"',
                    '"' + hsCode + '"',
                    '"' + buyer.replace(/"/g, '""') + '"',
                    '"' + buyerCountry.replace(/"/g, '""') + '"',
                    '"' + supplier.replace(/"/g, '""') + '"',
                    '"' + supplierCountry.replace(/"/g, '""') + '"',
                    '"' + amount + '"',
                    '"' + weight + '"',
                    '"' + quantity + '"',
                    '"' + source + '"',
                    '"' + importExportType + '"' // 新增的进出口类型列
                ];
                pageData.push(rowData.join(','));
            }
        });
        return pageData;
    }

    function parseCurrentPageData(downloadNow = true) {
        const data = extractRowsData();
        if (data.length === 0) {
            alert('未在当前页面检测到符合要求的海关表格数据！');
            return [];
        }
        if (downloadNow) {
            const currentCountry = getCurrentFilterCountry();
            let csvContent = '\uFEFF';
            const headers = ['日期', '贸易产品信息', 'HS编码', '采购商', '采购商国家', '供应商', '供应商国家', '金额', '重量', '数量', '数据来源', '进出口类型'];
            csvContent += headers.join(',') + '\n' + data.join('\n') + '\n';
            downloadCSV(csvContent, `海关数据_${currentCountry}_${new Date().toISOString().slice(0, 10)}.csv`);
        }
        return data;
    }

    function downloadCSV(content, filename) {
        const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    async function startAutoPaginationExport() {
        const inputPages = prompt('请输入要自动导出的总页数（例如：15）：', '15');
        if (!inputPages || isNaN(inputPages)) return;
        const totalPages = parseInt(inputPages, 10);

        let allRowsData = [];
        let headers = ['日期', '贸易产品信息', 'HS编码', '采购商', '采购商国家', '供应商', '供应商国家', '金额', '重量', '数量', '数据来源', '进出口类型'];

        for (let i = 1; i <= totalPages; i++) {
            console.log(`正在抓取第 ${i}/${totalPages} 页...`);
            await sleep(1500);

            const pageData = extractRowsData();
            if (pageData.length > 0) {
                allRowsData = allRowsData.concat(pageData);
            } else {
                console.warn(`第 ${i} 页未获取到数据。`);
            }

            if (i < totalPages) {
                const nextBtn = document.querySelector('.okki-pagination-next button') || document.querySelector('.okki-pagination-next');
                if (!nextBtn) {
                    alert('未找到“下一页”按钮，自动翻页中止。');
                    break;
                }

                const parentLi = nextBtn.closest('li');
                if (parentLi && parentLi.getAttribute('aria-disabled') === 'true') {
                    alert('已到达最后一页！');
                    break;
                }

                nextBtn.click();
                await sleep(12000);
            }
        }

        if (allRowsData.length > 0) {
            const currentCountry = getCurrentFilterCountry();
            let csvContent = '\uFEFF';
            csvContent += headers.join(',') + '\n' + allRowsData.join('\n') + '\n';
            downloadCSV(csvContent, `海关数据_${currentCountry}_多页合集_${new Date().toISOString().slice(0, 10)}.csv`);
            alert(`成功导出前 ${totalPages} 页，共计 ${allRowsData.length} 条数据！`);
        } else {
            alert('未成功获取到任何数据。');
        }
    }

    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    window.addEventListener('load', () => {
        setTimeout(createExportButtons, 1500);
    });

    setInterval(createExportButtons, 3000);
})();
