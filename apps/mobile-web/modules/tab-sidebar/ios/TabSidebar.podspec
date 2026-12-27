Pod::Spec.new do |s|
  s.name           = 'TabSidebar'
  s.version        = '1.0.0'
  s.summary        = 'Extra sections in the iPad sidebar for Cluestone'
  s.description    = 'A small Expo module that adds sections of links, with thumbnails, to the system sidebar of the native tabs (iPadOS 26.1 UITabGroup).'
  s.author         = 'Cluestone'
  s.homepage       = 'https://github.com/aettic/cluestone'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,mm,swift}'
end
