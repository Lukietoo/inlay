// Prices in whole US dollars. The same selection is shared by both camera framings.
// The geometry is authored against the source photo's pixel dimensions.
// Each hotspot stores the object's anchor, the label's center, and the crop for inspection.
const rooms = [
  {
    file: 'canyon',
    title: 'Canyon House',
    type: 'Living room',
    items: [
      ['Sling chair', 890, 'Oiled oak and saddle leather', 'A slung leather seat softens the angular frame.'],
      [
        'Abstract canvas',
        640,
        'Pigment on linen with an oak frame',
        'A wide sweep of rust picks up the tones of the chair.',
      ],
      [
        'Modular sofa',
        3240,
        'Washed linen with feather cushions',
        'Three deep seats form the low, continuous profile.',
      ],
      ['Paper lamp', 295, 'Rice paper and blackened steel', 'Fine ribs soften the light from the globe.'],
      [
        'Coffee table',
        1180,
        'Solid walnut with a recessed base',
        'A heavy slab appears to float above the rug.',
      ],
      ['Woven rug', 560, 'Natural jute and cotton', 'A tight weave brings the seating area together.'],
    ],
    wide: {
      plane: [350, 78, 1393, 623, 836, 379, 84],
      points: [
        [222, 573, 238, 375, 80, 449, 366, 313],
        [744, 287, 482, 211, 550, 119, 576, 359],
        [1081, 556, 1118, 388, 410, 475, 878, 184],
        [1348, 381, 1396, 209, 1205, 285, 283, 372],
        [813, 706, 581, 748, 500, 578, 650, 200],
        [1168, 763, 1384, 701, 1150, 681, 205, 154],
      ],
      silhouettes: [
        'M95 473 Q100 458 124 470 L239 461 Q263 453 265 473 L284 518 L332 605 L408 589 Q438 587 422 610 L385 638 L418 709 L401 714 L365 663 L240 691 L281 746 L267 756 L211 683 L121 695 L111 731 L90 727 L119 531 Z',
        'M560 132L1112 133L1112 458L560 459Z',
        'M393 527 Q414 508 525 503 L522 483 Q640 488 722 482 L722 502 L745 502 L744 491 L952 491 L958 502 L984 502 L985 482 L1166 483 L1165 503 Q1290 507 1299 525 L1304 636 Q1299 650 1270 649 L1111 648L1064 619L1005 619L1010 600Q940 583 879 599L887 619L765 619L765 608L659 608L648 619L590 619L551 648L405 648L388 640Z',
        'M1269 384 C1274 288 1429 285 1425 388 C1419 476 1271 479 1269 384Z',
        'M529 664L590 619L648 619L659 608L765 608L765 619L887 620L879 599Q940 583 1010 600L1005 618L1064 618L1129 665L1129 729L1054 729L1054 760L599 760L599 730L529 730Z',
        'M43 832 L378 648L1292 648L1621 832Z',
      ],
      details:
        'M124 638L415 592M94 692L390 646M108 476L275 751M258 467L413 710 M467 580L715 578L961 578L1224 578M466 579L466 646M713 579L713 619M966 579L966 593M1226 578L1226 645 M1332 451L1304 585M1347 451L1340 641M1362 451L1405 641 M1269 384Q1348 404 1425 384M1290 332Q1346 346 1407 333M1285 433Q1346 446 1412 432 M529 665H1129M530 730H1128M562 643H1094',
    },
  },
  {
    file: 'loft',
    title: 'Mercer Loft',
    type: 'Study',
    items: [
      ['Floor vase', 220, 'Hand-thrown glazed stoneware', 'A narrow neck holds the weight of a tall branch.'],
      [
        'Office chair',
        780,
        'Black leather and polished chrome',
        'A ribbed back rests on a slim swivel base.',
      ],
      ['Framed print', 370, 'Archival paper with a walnut frame', 'An indigo circle echoes the evening sky.'],
      ['Dome lamp', 310, 'Vermilion enamel over spun steel', 'A low shade pools warm light on the desktop.'],
      [
        'Writing desk',
        1840,
        'American walnut with a satin finish',
        'A slim writing surface sits above sculpted legs.',
      ],
      ['Medallion rug', 960, 'Hand-knotted wool', 'A faded field of red and indigo grounds the desk.'],
    ],
    wide: {
      plane: [330, -115, 1372, 644, 845, 390, 85],
      points: [
        [406, 494, 260, 332, 342, 393, 152, 245],
        [690, 473, 667, 261, 590, 389, 270, 227],
        [1088, 251, 1307, 208, 925, 42, 310, 348],
        [1141, 429, 1378, 470, 1038, 358, 207, 196],
        [962, 586, 994, 724, 364, 493, 961, 341],
        [501, 816, 301, 699, 551, 758, 505, 130],
      ],
      silhouettes: [
        'M373 438L450 437Q493 486 466 587L444 624L382 624Q339 512 373 438Z',
        'M618 414L776 416L792 501L828 507L845 616L780 649L641 638Z',
        'M943 55L1215 56L1215 378L943 378Z',
        'M1065 449 Q1074 385 1138 386 Q1210 382 1220 448L1165 450L1159 515L1187 521L1188 533L1100 533L1101 520L1131 515L1122 450Z',
        'M366 548L436 513L1240 513L1303 546L1302 561L1186 562L1218 810L1198 814L1155 645L1117 646L1124 753L1110 753L1097 653L976 644L905 591L545 593L524 757L513 754L515 624L476 814L459 815L472 562L369 558Z',
        'M126 881L378 660L1262 661L1528 878Z',
      ],
      details:
        'M496 447H618M782 447H1068 M1220 447H1331V641H1194M630 446L766 446M632 475L778 475M641 504L787 504 M369 554L1303 554M460 565L1197 565M710 640L719 693L620 712M719 693L735 740M719 693L838 713M520 339H578V439H520ZM1234 340H1305V440H1234Z',
    },
  },
  {
    file: 'tide',
    title: 'Tide Retreat',
    type: 'Bedroom',
    items: [
      [
        'Opal pendant',
        280,
        'Opal glass and brass',
        'A single suspended globe leaves the surface below free.',
      ],
      ['Nightstand', 525, 'Honed travertine', 'A simple stone block with a naturally open grain.'],
      [
        'Platform bed',
        2250,
        'Walnut frame and linen bedding',
        'A low plinth keeps the view across the room open.',
      ],
      ['Wool throw', 175, 'Olive merino wool', 'A mossy band of texture against the washed linen.'],
      ['Woven bench', 740, 'Oak and handwoven rush', 'A light open frame echoes the lines of the bed.'],
      ['Flatweave rug', 495, 'Undyed cotton and flax', 'A quiet woven surface under the bench.'],
    ],
    wide: {
      plane: [239, -31, 1269, 597, 838, 358, 83],
      points: [
        [380, 319, 569, 213, 289, 188, 184, 200],
        [351, 538, 222, 391, 247, 383, 211, 265],
        [915, 428, 940, 246, 380, 361, 926, 350],
        [1093, 506, 1334, 372, 763, 422, 375, 169],
        [906, 659, 737, 745, 451, 596, 808, 236],
        [1314, 776, 1417, 657, 822, 798, 556, 80],
      ],
      silhouettes: [
        'M337 314 C337 279 423 277 424 314 C425 355 337 358 337 314Z',
        'M279 486L442 477L442 617L279 617Z',
        'M478 394L566 392L566 382Q681 392 811 376L815 391L819 381L1071 385L1070 392L1159 393L1159 477Q1268 496 1316 661L1312 695L369 695L365 661Q390 574 478 487Z',
        'M407 553L479 482L1153 476L1230 541Q879 518 407 553Z',
        'M480 648L545 621L1151 622L1230 651L1225 819L1208 819L1204 676H503L499 819L482 819Z',
        'M42 870L305 646L1350 644L1670 870Z',
      ],
      details:
        'M381 0V289M283 488L424 488L442 478M421 486V529M478 484Q817 461 1159 478 M482 652L1230 651M483 676H1222M490 742H1216M491 749H1213M552 678L544 781M1142 678L1144 784',
    },
  },
]
// Phone compositions have independent perspective and anchors. Label positions in
// portrait use fractions of the working area between the two interface bars.
rooms[0].tall = {
  plane: [188, 605, 790, 979, 485, 800, 59],
  points: [
    [136, 948, 0.15, 0.44],
    [383, 734, 0.29, 0.2],
    [553, 912, 0.542, 0.433],
    [758, 819, 0.82, 0.275],
    [461, 1013, 0.33, 0.82],
    [717, 1057, 0.801, 0.86],
  ],
  silhouettes: [
    'M65 876L142 868L190 952L245 950L213 974L243 1016L236 1021L206 982L140 1005L163 1043L153 1047L119 999L74 1012L68 1033L61 1029L78 890Z',
    'M309 642H635V862H309Z',
    'M217 908L288 893L290 879H407L409 887H547L558 879L665 880L669 896Q728 894 739 913L739 984L633 984L608 964H571V950H500V964H433V957H375L371 966L335 966L310 984L216 985Z',
    'M712 811C710 751 805 751 805 810C805 875 710 872 712 811Z',
    'M304 988L335 966H371L375 957H433V964H500V950H571V965L608 964L637 988V1031H599V1048H342V1029H304Z',
    'M32 1093L182 982H730L904 1093Z',
  ],
  details:
    'M66 875L161 1045M72 1005L242 961M258 943H694M405 941V963M749 857L738 920M758 858V980M766 858L797 980M712 812Q758 823 804 812 M303 988H636M304 1028H637',
}
rooms[1].tall = {
  plane: [168, 424, 788, 990, 487, 831, 61],
  points: [
    [206, 895, 0.155, 0.405],
    [396, 889, 0.39, 0.288],
    [582, 718, 0.565, 0.1],
    [657, 859, 0.821, 0.425],
    [524, 958, 0.68, 0.815],
    [309, 1093, 0.235, 0.91],
  ],
  silhouettes: [
    'M177 868H232Q254 915 228 983L192 986Q161 931 177 868Z',
    'M341 855H431L446 913H462L474 976L396 994L349 977Z',
    'M534 628H706V830H534Z',
    'M611 874Q615 838 660 837Q700 835 706 875L670 876L667 918L683 926L628 924L651 914L649 878Z',
    'M190 938L241 914H716L752 944L681 946L694 1100H684L668 1000L642 1001L642 1066H634L636 1001L551 998L513 962H300L288 1069H280L283 986L253 1101L246 1100L258 947Z',
    'M46 1144L178 1009L740 1011L892 1144Z',
  ],
  details:
    'M188 942H754M345 878H430M345 898H435M404 983V1024L337 1033M406 1024L475 1035M405 1027L410 1057M275 806H314V866H275ZM722 805H758V867H722Z',
}
rooms[2].tall = {
  plane: [121, 455, 763, 999, 456, 843, 62],
  points: [
    [201, 814, 0.203, 0.234],
    [183, 965, 0.173, 0.735],
    [531, 885, 0.5, 0.348],
    [636, 940, 0.845, 0.476],
    [504, 1036, 0.473, 0.92],
    [740, 1123, 0.836, 0.805],
  ],
  silhouettes: [
    'M175 812C175 789 231 789 230 813C230 842 175 837 175 812Z',
    'M144 921L242 917L230 1006L145 1006Z',
    'M263 864H318L320 854H459L463 861L475 857H622V862H677V919Q770 1015 751 1054L215 1054Q179 1044 263 927Z',
    'M236 969L268 927L672 920L715 960Q505 945 236 969Z',
    'M275 1029L308 1008H655L696 1032V1130H687V1047H289V1127H276Z',
    'M24 1164L165 1022H797L935 1164Z',
  ],
  details:
    'M196 419L202 792 M148 922H231L242 917 M278 1029H692 M277 1088H691M278 1049H695M309 1050V1103M641 1050V1102',
}
function estimate(index, excluded) {
  return rooms[index].items.reduce((s, item, i) => s + (excluded & (1 << i) ? 0 : item[1] || 0), 0)
}
function dollars(value) {
  if (value == null) return 'Check'
  const cents = Math.round(value * 100)
  return (
    '$' +
    (cents / 100).toLocaleString('en-US', {
      minimumFractionDigits: cents % 100 ? 2 : 0,
      maximumFractionDigits: 2,
    })
  )
}
// Detail crops for the three portrait compositions.
;[
  [
    [55, 850, 196, 201],
    [301, 631, 345, 240],
    [225, 873, 490, 110],
    [668, 747, 175, 235],
    [299, 934, 347, 132],
    [437, 1040, 342, 51],
  ],
  [
    [154, 814, 124, 179],
    [304, 825, 193, 151],
    [511, 600, 211, 256],
    [578, 807, 164, 136],
    [208, 898, 537, 211],
    [170, 1065, 683, 84],
  ],
  [
    [134, 749, 139, 115],
    [133, 849, 120, 164],
    [237, 838, 458, 173],
    [294, 876, 346, 126],
    [256, 1001, 462, 133],
    [447, 1128, 342, 36],
  ],
].forEach((row, i) => row.forEach((crop, j) => rooms[i].tall.points[j].push(...crop)))
