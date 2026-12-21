Pod::Spec.new do |s|
  s.name           = 'DuoHinge'
  s.version        = '1.0.0'
  s.summary        = 'Reads the iPhone Duo hinge for Cluestone'
  s.description    = 'A small Expo module that reports the iPhone Duo hinge status and angle (iOS 27.1 UIHingeInteraction).'
  s.author         = 'Cluestone'
  s.homepage       = 'https://github.com/aettic/cluestone'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,mm,swift}'
end
