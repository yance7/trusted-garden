type Triple = [number,number,number];
export interface FieldPhoto { view:string; en:string; zh:string; eye:Triple; target:Triple; time:number; }
export const fieldPhotos: Record<string,FieldPhoto> = {
  field:{view:'field',en:'Trial plots',zh:'试验田全景',eye:[-2.8,4.8,12.3],target:[-9.3,1.4,.4],time:.21},
  corn:{view:'field',en:'Maize in backlight',zh:'逆光玉米',eye:[-3.94,1.63,8.76],target:[-5.00,1.63,8.57],time:.18},
  rice:{view:'north',en:'Rice panicles',zh:'稻穗近景',eye:[-3.46,1.22,12.36],target:[-4.90,.86,12.00],time:.19},
  pond:{view:'pond',en:'The rain-washed bank',zh:'雨后池岸',eye:[10.3,2.5,8.55],target:[9.6,1.19,4.70],time:.16},
  feeder:{view:'pond',en:'Metered feeder',zh:'池岸定量投喂机',eye:[13.55,2.18,9.55],target:[11.92,1.93,6.02],time:.19},
  services:{view:'field',en:'Service access',zh:'田间检修井',eye:[.24,1.62,8.95],target:[1.32,.16,6.57],time:.21},
  aqua:{view:'aqua',en:'Greenhouse return',zh:'温室回水',eye:[14.8,3.65,-.5],target:[9.1,1.45,-6.7],time:.27},
  control:{view:'control',en:'Pavilion at dusk',zh:'暮色控制室',eye:[1.8,2.18,-13.7],target:[4.14,1.79,-9.32],time:.98}
};
