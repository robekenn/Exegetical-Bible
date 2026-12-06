import {Capacitor} from '@capacitor/core';
document.getElementById('platform').textContent=Capacitor.getPlatform();
document.getElementById('bridge').textContent=Capacitor.isNativePlatform()?'Available':'Web preview · Open an iOS or Android build to check the native bridge';
