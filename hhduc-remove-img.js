// ==UserScript==
// @name         去掉播放暂停图片广告
// @namespace    https://github.com/qyz-admin/iqifui-tools
// @author       iqifui
// @description  实时监测并自动移除该播放页面的暂停图片广告  https://www.hhduc.com/vod/play/144590/1/1284768
// @match        www.hhduc.com/vod/play/*
// @match        *hhduc.com*
// @updateURL    https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/hhduc-remove-img.js
// @downloadURL  https://raw.githubusercontent.com/qyz-admin/iqifui-tools/main/scripts/hhduc-remove-img.js
// @grant        none
// @run-at       document-start
// @icon         https://obs.3688baihuo.com/upload/site_logo/20260531-1/7a39146e3ce2be90d49883aa11b83656.png
// ==/UserScript==

(function() {
    'use strict';

    const observer = new MutationObserver(function() {
        const adContainer = document.querySelector('.video-ad-pause__Container-sc-6dc66281-0');
        if (adContainer) {
            adContainer.remove();
            console.log('已去除图片');
        }
    });

    // 确保在 body 可用后立即启动监听
    const startObserving = () => {
        if (document.body) {
            observer.observe(document.body, { childList: true, subtree: true });
           console.log('启动监听');
        } else {
            document.addEventListener('DOMContentLoaded', () => {
                observer.observe(document.body, { childList: true, subtree: true });
                console.log('重新启动监听');
            });
        }
    };

    startObserving();
})();
